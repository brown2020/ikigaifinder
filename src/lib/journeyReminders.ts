"use server";

import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/firebase/firebaseAdmin";
import { requireAuth } from "@/lib/auth/session-server";

export async function journeyReminders(enabled?: boolean, expectedUid?: string) {
  const { uid } = await requireAuth();
  if (uid.includes("/") || (enabled !== undefined && (typeof enabled !== "boolean" || uid !== expectedUid))) {
    throw new Error("Check your account and try again.");
  }
  const ref = adminDb.doc(`_journeyReminders/${uid}`);
  if (enabled === false) {
    await ref.delete();
    return { uid, enabled: false };
  }
  const account = await adminAuth.getUser(uid);
  if (!account.emailVerified || account.disabled || !account.email) return { uid, enabled: false, unavailable: true };
  const preference = await ref.get();
  if (preference.get("email") === account.email) return { uid, enabled: true };
  if (enabled) {
    await ref.set({ email: account.email, token: randomUUID(), subscribedAt: FieldValue.serverTimestamp() });
    return { uid, enabled: true };
  }
  return { uid, enabled: false };
}
