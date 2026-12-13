import "server-only";
import { createHash } from "node:crypto";
import { ADMIN_EMAIL_DOMAIN } from "@/constants/adminEmail";

export const unconfirmed = "Resend didn’t confirm acceptance. Check the Resend dashboard before changing the message.";

export async function deliver(key: string, body: string, identity: string, batch: boolean) {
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
