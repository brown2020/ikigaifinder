import "server-only";

import { adminAuth } from "@/firebase/firebaseAdmin";

/** Session claims can outlive a verification or email change. Use only a verified session's UID. */
export async function emailVerificationError(sessionUid: string) {
  try {
    const user = await adminAuth.getUser(sessionUid);
    if (!user.disabled && user.emailVerified === true) return null;
    return { status: 403, error: "Verify your email to continue." };
  } catch {
    return { status: 503, error: "We couldn't check your email verification. Please try again." };
  }
}
