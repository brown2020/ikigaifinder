"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { ADMIN_EMAIL_DOMAIN, ADMIN_EMAIL_FROM, IKIGAI_LINK } from "@/constants/adminEmail";
import { company } from "@/constants/company";
import { adminAuth, adminDb } from "@/firebase/firebaseAdmin";
import { isAdmin } from "@/lib/auth/admin";
import { requireAuth } from "@/lib/auth/session-server";
import { emailAudience } from "@/lib/emailAudience";
import { rateLimitAdminEmail } from "@/lib/rateLimit";
import { adminEmailSchema, audienceSchema, groupEmailSchema, type AdminEmailInput, type EmailAudience, type GroupEmail } from "@/lib/validation";
import { renderIkigaiEmail } from "@/utils/ikigaiEmail";
import { absoluteSiteUrl } from "@/utils/siteUrl";
import { savedCoverPath } from "@/utils/storageUrl";

const unauthorized = "Admin session expired. Sign in again.";
const unavailable = "Couldn’t check the account. Try again.";
const unconfirmed = "Resend didn’t confirm acceptance. Check the Resend dashboard before changing the message.";

async function recipient(uid: string) {
  const account = await adminAuth.getUser(uid);
  if (account.disabled || !account.emailVerified) return null;
  return adminEmailSchema.shape.expectedEmail.safeParse(account.email).data ?? null;
}

async function publishedCard(uid: string) {
  if (uid.includes("/")) return false;
  const [card] = await adminDb.getAll(adminDb.doc(`ikigaiUsers/${uid}/ikigai/main`), {
    fieldMask: ["ikigaiCoverImage", "ikigaiSharableUrl"],
  });
  return card.get("ikigaiSharableUrl") === true && !!savedCoverPath(uid, card.get("ikigaiCoverImage"));
}

export async function prepareAdminEmail(uid: string) {
  const session = await requireAuth().catch(() => null);
  if (!session || !isAdmin(session.uid)) return { error: unauthorized };
  if (!adminEmailSchema.shape.uid.safeParse(uid).success) return { error: unavailable };
  try {
    const email = await recipient(uid);
    if (!email) return { error: "Email requires an active account with a verified sign-in address." };
    return { email, configured: !!process.env.RESEND_API_KEY?.trim() };
  } catch {
    return { error: unavailable };
  }
}

export async function sendAdminEmail(input: AdminEmailInput) {
  const session = await requireAuth().catch(() => null);
  if (!session || !isAdmin(session.uid)) return { error: unauthorized };
  const parsed = adminEmailSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the recipient, subject and message." };
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { error: "Email is not configured. Set RESEND_API_KEY and redeploy." };
  if (!(await rateLimitAdminEmail()).success) return { error: "Email is temporarily limited. Try again in a minute." };

  const { uid, expectedEmail, subject, message } = parsed.data;
  let email: string | null;
  try {
    email = await recipient(uid);
  } catch {
    return { error: unavailable };
  }
  if (!email || email !== expectedEmail) return { error: "The recipient changed. Reopen the account before sending." };

  const published = message.includes(IKIGAI_LINK) && await publishedCard(uid).catch(() => false);
  const draft = { from: ADMIN_EMAIL_FROM, to: [email], subject, text: message };
  const body = JSON.stringify({ ...draft, text: renderIkigaiEmail(message, uid, published) });
  const result = await deliver(key, body, JSON.stringify(draft), false);
  if (result.error) return { error: result.error };
  const receipt = z.object({ id: z.uuid() }).safeParse(result.data);
  return receipt.success ? { id: receipt.data.id } : { error: unconfirmed };
}

export async function previewGroupEmail(input: EmailAudience) {
  const session = await requireAuth().catch(() => null);
  if (!session || !isAdmin(session.uid)) return { error: unauthorized };
  const parsed = audienceSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the audience filters." };
  try {
    const { recipients, ...counts } = await emailAudience(parsed.data);
    return {
      ...counts, configured: !!process.env.RESEND_API_KEY?.trim(),
      recipients: recipients.map(({ uid, expectedEmail }) => ({ uid, expectedEmail })),
    };
  } catch {
    return { error: "Couldn’t load the audience. Try again." };
  }
}

function groupMessage(email: string, subject: string, message: string, token?: string) {
  const base = { from: ADMIN_EMAIL_FROM, to: [email], subject, text: message };
  if (!token) return base;
  const url = absoluteSiteUrl(`/api/unsubscribe?token=${token}`);
  return {
    ...base,
    text: `${message}\n\nYou requested Ikigai Finder reminders. Unsubscribe: ${url}\n${company.companyName} ${company.companyAddress}, ${company.companyLocation}`,
    headers: { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

export async function sendGroupEmail(input: GroupEmail) {
  const session = await requireAuth().catch(() => null);
  if (!session || !isAdmin(session.uid)) return { error: unauthorized };
  const parsed = groupEmailSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the audience, subject and message." };
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { error: "Email is not configured in this environment." };
  if (!(await rateLimitAdminEmail()).success) return { error: "Send limit reached. Continue in a minute." };

  const { recipients, audience, subject, message } = parsed.data;
  const live = await emailAudience(audience, recipients, message.includes(IKIGAI_LINK)).catch(() => null);
  if (!live) return { error: "Couldn’t recheck this group. Try again." };
  const reviewed = new Map(recipients.map(({ uid, expectedEmail }) => [uid, expectedEmail]));
  const messages = live.recipients.filter(({ uid, expectedEmail }) => reviewed.get(uid) === expectedEmail)
    .map(({ uid, expectedEmail, published, token }) =>
      groupMessage(expectedEmail, subject, renderIkigaiEmail(message, uid, published), token));
  if (!messages.length) return { accepted: 0 };

  // Keep the same key if a recipient opts out between a lost response and a retry.
  // Resend rejects a changed payload for that key instead of sending the others twice.
  const identity = JSON.stringify([recipients.map((r) => r.expectedEmail).sort(), subject, message]);
  const result = await deliver(key, JSON.stringify(messages), identity, true);
  if (result.error) return { error: result.error };
  const receipt = z.object({ data: z.array(z.object({ id: z.uuid() })).length(messages.length) }).safeParse(result.data);
  return receipt.success ? { accepted: messages.length } : { error: unconfirmed };
}

async function deliver(key: string, body: string, identity: string, batch: boolean) {
  const fingerprint = createHash("sha256").update(identity).digest("hex");
  try {
    const response = await fetch(batch ? "https://api.resend.com/emails/batch" : "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `ikigai-admin/${fingerprint}`,
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 401 || response.status === 403) {
      return { error: `Check the Resend API key and verify ${ADMIN_EMAIL_DOMAIN} in Resend.` };
    }
    if (response.status === 429) return { error: "Resend’s sending limit was reached. Check your quota before retrying." };
    if (!response.ok) return { error: unconfirmed };
    return { data: await response.json() as unknown };
  } catch {
    return { error: unconfirmed };
  }
}
