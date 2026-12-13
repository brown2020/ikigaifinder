"use server";

import type { UserRecord } from "firebase-admin/auth";
import { z } from "zod";
import { ADMIN_EMAIL_FROM, VERIFICATION_SUBJECT } from "@/constants/adminEmail";
import { adminAuth } from "@/firebase/firebaseAdmin";
import { isAdmin } from "@/lib/auth/admin";
import { requireAuth } from "@/lib/auth/session-server";
import { rateLimitAdminEmail, rateLimitVerification } from "@/lib/rateLimit";
import { deliver } from "@/lib/resend";
import { groupEmailSchema, verificationAddressSchema, type GroupEmail } from "@/lib/validation";
import { absoluteSiteUrl } from "@/utils/siteUrl";

const unavailable = "We couldn’t send the verification email. Please try again later.";
const signIn = "Please sign in again to verify your email.";
const receipt = z.object({ id: z.uuid() });

function unverifiedAddress(user: UserRecord) {
  if (user.disabled || user.emailVerified !== false) return;
  return verificationAddressSchema.safeParse(user.email).data;
}

// Verification links stay between Firebase, the mail provider and the inbox.
async function message(email: string) {
  const link = await adminAuth.generateEmailVerificationLink(email, { url: absoluteSiteUrl("/dashboard") });
  const href = new URL(link);
  if (href.protocol !== "https:") throw new Error("Invalid verification link");
  const intro = "Confirm your email to generate ideas, insights and images, or publish your Ikigai card.";
  const footer = "Return to your open Ikigai Finder tab after verifying. If you didn’t create an account, ignore this email.";
  return {
    from: `Ikigai Finder <${ADMIN_EMAIL_FROM}>`,
    to: [email],
    subject: VERIFICATION_SUBJECT,
    text: `${intro}\n\nVerify your email: ${link}\n\n${footer}`,
    html: `<div style="max-width:480px;margin:auto;padding:32px;background:#faf7f2;color:#1f1a17;font:16px/1.6 sans-serif">
      <h1 style="font:600 28px Georgia,serif">Ikigai Finder</h1><p>${intro}</p>
      <a style="display:inline-block;padding:12px 22px;border-radius:28px;background:#b8401a;color:white;text-decoration:none"
        href="${href.href.replaceAll("&", "&amp;")}">Verify my email</a>
      <p style="font-size:14px;color:#6b625a">${footer}</p></div>`,
  };
}

export async function requestVerificationEmail(expectedUid: string) {
  const session = await requireAuth().catch(() => null);
  if (!session || session.uid !== expectedUid) return { error: signIn };
  try {
    const account = await adminAuth.getUser(session.uid);
    const email = unverifiedAddress(account);
    if (!email) return { error: "Check your verification status or sign in again." };
    if (!(await rateLimitVerification(session.uid, false))) {
      return { error: "Please wait a minute between requests. You can request up to five links per day." };
    }
    const key = process.env.RESEND_API_KEY?.trim();
    // Use Firebase's own delivery in environments without Resend, never after an ambiguous send.
    if (!key) return { useFirebase: true };
    const body = JSON.stringify(await message(email));
    const result = await deliver(key, body, body, false);
    if (receipt.safeParse(result.data).success) return { sent: true };
  } catch {
    // Provider errors can contain an address or a one-time link.
  }
  return { error: unavailable };
}

async function prepareReminder({ uid, email }: { uid: string; email: string }) {
  if (!(await rateLimitVerification(uid, true))) return null;
  return message(email);
}

export async function sendVerificationReminders(input: GroupEmail["recipients"]) {
  const session = await requireAuth().catch(() => null);
  if (!session || !isAdmin(session.uid)) return { error: "Admin session expired. Sign in again." };
  const parsed = groupEmailSchema.shape.recipients.safeParse(input);
  if (!parsed.success) return { error: "Check the selected accounts." };
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { error: "Email is not configured in this environment." };
  if (!(await rateLimitAdminEmail()).success) return { error: "Send limit reached. Try again in a minute." };

  const reviewed = new Map(parsed.data.map(({ uid, expectedEmail }) => [uid, expectedEmail]));
  const live = await adminAuth.getUsers([...reviewed.keys()].map((uid) => ({ uid }))).catch(() => null);
  if (!live) return { error: "Couldn’t recheck accounts. Try again." };
  const eligible = new Map<string, { uid: string; email: string }>();
  for (const account of live.users) {
    const email = unverifiedAddress(account);
    if (email && reviewed.get(account.uid) === email) {
      eligible.set(email.toLowerCase(), { uid: account.uid, email });
    }
  }

  const recipients = [...eligible.values()];
  const messages = [];
  let failed = 0;
  // Bound concurrent Firebase link creation independently of Resend's 100-message limit.
  for (let i = 0; i < recipients.length; i += 10) {
    const chunk = recipients.slice(i, i + 10);
    const results = await Promise.allSettled(chunk.map(prepareReminder));
    for (const result of results) {
      if (result.status === "rejected") failed++;
      else if (result.value) messages.push(result.value);
    }
  }
  const skipped = parsed.data.length - messages.length - failed;
  if (!messages.length) return { accepted: 0, skipped, failed };
  const body = JSON.stringify(messages);
  const result = await deliver(key, body, body, true);
  if (result.error) return { error: result.error };
  if (!z.object({ data: z.array(receipt).length(messages.length) }).safeParse(result.data).success) {
    return { error: "Check Resend for delivery status. Acceptance wasn’t confirmed." };
  }
  return { accepted: messages.length, skipped, failed };
}
