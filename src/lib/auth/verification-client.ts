"use client";

import { getIdToken, reload, sendEmailVerification, type User } from "firebase/auth";
import { auth } from "@/firebase/firebaseClient";
import { requestVerificationEmail } from "@/lib/verificationEmail";
import { useAuthStore } from "@/zustand/useAuthStore";

export async function sendVerification(user: User): Promise<string | null> {
  try {
    const result = await requestVerificationEmail(user.uid);
    if (result.error) return result.error;
    if (auth.currentUser !== user) return "Please sign in again.";
    if (result.useFirebase) await sendEmailVerification(user);
    return null;
  } catch {
    return "We couldn’t send the verification email. Please try again later.";
  }
}

/** Firebase doesn't fire onAuthStateChanged when a link is opened in another tab. */
export async function refreshVerification(uid: string) {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) return false;
  await reload(user);
  if (!user.emailVerified || auth.currentUser !== user) return false;
  await getIdToken(user, true);
  const state = useAuthStore.getState();
  if (auth.currentUser !== user || state.uid !== uid) return false;
  state.setAuthDetails({ authEmailVerified: true, authEmail: user.email ?? "" });
  return true;
}
