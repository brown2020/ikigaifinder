"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { ADMIN_EMAIL_DOMAIN, ADMIN_EMAIL_FROM, ADMIN_EMAIL_REPLY_TO } from "@/constants/adminEmail";
import { adminAuth } from "@/firebase/firebaseAdmin";
import { isAdmin } from "@/lib/auth/admin";
import { requireAuth } from "@/lib/auth/session-server";
import { rateLimitAdminEmail } from "@/lib/rateLimit";
import { adminEmailSchema, type AdminEmailInput } from "@/lib/validation";

const unauthorized = "Admin session expired. Sign in again.";
const unavailable = "Couldn’t check the account. Try again.";
const unconfirmed = "Resend didn’t confirm acceptance. Check the Resend dashboard before changing the message.";

async function recipient(uid: string) {
  const account = await adminAuth.getUser(uid);
  if (account.disabled || !account.emailVerified) return null;
  return adminEmailSchema.shape.expectedEmail.safeParse(account.email).data ?? null;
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

  const body = JSON.stringify({
    from: ADMIN_EMAIL_FROM, reply_to: ADMIN_EMAIL_REPLY_TO, to: [email], subject, text: message,
  });
  // Resend remembers identical requests for 24 hours, including retries after a lost response.
  const fingerprint = createHash("sha256").update(body).digest("hex");
  try {
    const response = await fetch("https://api.resend.com/emails", {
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
    const result = z.object({ id: z.uuid() }).safeParse(await response.json());
    return result.success ? { id: result.data.id } : { error: unconfirmed };
  } catch {
    return { error: unconfirmed };
  }
}
