"use client";

import { useState, useCallback } from "react";
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendSignInLinkToEmail,
  sendPasswordResetEmail,
  updateProfile as updateAuthProfile,
  AuthError,
} from "firebase/auth";
import { auth, hasClientConfig } from "@/firebase/firebaseClient";
import { useAuthStore, useIkigaiStore, useProfileStore } from "@/zustand";
import { splitPersonName } from "@/utils/personName";
import { getIdToken } from "firebase/auth";
import {
  clearServerSession,
  createServerSession,
} from "@/lib/auth/session-client";
import { isReactNativeWebView } from "@/utils/platform";
import { safeInternalPath } from "@/components/auth/auth-page-utils";
import { sendVerification } from "@/lib/auth/verification-client";

// ============================================================================
// Types
// ============================================================================

interface UseAuthActionsReturn {
  /** Whether an auth action is in progress */
  isLoading: boolean;
  /** Current error message, if any */
  error: string;
  /** Clear the current error */
  clearError: () => void;
  /** Sign in with Google OAuth */
  signInWithGoogle: (onSuccess?: () => void) => Promise<void>;
  /** Sign in with email and password */
  loginWithEmail: (
    email: string,
    password: string,
    onSuccess?: () => void
  ) => Promise<void>;
  /** Sign up with email and password */
  signupWithEmail: (
    email: string,
    password: string,
    name: string,
    onSuccess?: (verificationError: string | null) => void
  ) => Promise<void>;
  /** Sign out the current user */
  signOut: (onSuccess?: () => void) => Promise<void>;
  /** Send a magic link for passwordless sign-in */
  sendMagicLink: (email: string, name: string) => Promise<boolean>;
  /** Send a password reset email */
  resetPassword: (email: string) => Promise<boolean>;
}

// ============================================================================
// Error Messages
// ============================================================================

const ERROR_MESSAGES: Record<string, string> = {
  "auth/user-not-found": "Invalid email or password.",
  "auth/invalid-credential": "Invalid email or password.",
  "auth/wrong-password": "Invalid email or password.",
  "auth/email-already-in-use": "An account with this email already exists.",
  "auth/weak-password": "Password should be at least 6 characters long.",
  "auth/invalid-email": "Please enter a valid email address.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/too-many-requests": "Too many failed attempts. Please try again later.",
  "auth/network-request-failed": "Network error. Please check your connection.",
  "auth/quota-exceeded": "Daily email sign-in limit exceeded.",
};

const SILENT_ERROR_CODES = [
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
];

// ============================================================================
// Hook Implementation
// ============================================================================

/**
 * Custom hook for Firebase authentication actions
 *
 * Provides methods for:
 * - Google OAuth sign-in
 * - Email/password authentication
 * - Magic link (passwordless) authentication
 * - Password reset
 * - Sign out
 */
export function useAuthActions(): UseAuthActionsReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const clearAuthDetails = useAuthStore((state) => state.clearAuthDetails);
  const setAuthDetails = useAuthStore((state) => state.setAuthDetails);

  /**
   * Clear the current error state
   */
  const clearError = useCallback(() => {
    setError("");
  }, []);

  const ensureClient = useCallback((): boolean => {
    if (!hasClientConfig || !auth) {
      setError("Authentication is not configured.");
      setIsLoading(false);
      return false;
    }
    return true;
  }, []);

  /**
   * Handle Firebase auth errors with user-friendly messages
   */
  const handleAuthError = useCallback((err: unknown): void => {
    const firebaseError = err as AuthError;

    // Ignore user cancellations
    if (firebaseError.code && SILENT_ERROR_CODES.includes(firebaseError.code)) {
      return;
    }

    const code = firebaseError.code || "auth/unknown";
    // Expected auth failures: warn the code string only — never console.error(Error).
    console.warn(code);

    const errorMessage =
      ERROR_MESSAGES[firebaseError.code] ??
      "An unexpected error occurred. Please try again.";

    setError(errorMessage);
  }, []);

  /**
   * Sign in with Google OAuth
   */
  const signInWithGoogle = useCallback(
    async (onSuccess?: () => void): Promise<void> => {
      if (isReactNativeWebView()) {
        setError("Google sign-in isn't available in the app. Please use your email instead.");
        return;
      }
      setIsLoading(true);
      setError("");
      if (!ensureClient()) return;

      try {
        const provider = new GoogleAuthProvider();
        await signInWithPopup(auth, provider);
        const currentUser = auth.currentUser;
        if (currentUser) {
          const idToken = await getIdToken(currentUser, true);
          await createServerSession(idToken);
        }
        onSuccess?.();
      } catch (err) {
        handleAuthError(err);
      } finally {
        setIsLoading(false);
      }
    },
    [handleAuthError, ensureClient]
  );

  /**
   * Sign in with email and password
   */
  const loginWithEmail = useCallback(
    async (
      email: string,
      password: string,
      onSuccess?: () => void
    ): Promise<void> => {
      setIsLoading(true);
      setError("");
      if (!ensureClient()) return;

      try {
        await signInWithEmailAndPassword(auth, email, password);
        const currentUser = auth.currentUser;
        if (currentUser) {
          const idToken = await getIdToken(currentUser, true);
          await createServerSession(idToken);
        }

        // Store for form pre-fill
        if (typeof window !== "undefined") {
          window.localStorage.setItem("generateEmail", email);
          window.localStorage.setItem("generateName", email.split("@")[0]);
        }

        onSuccess?.();
      } catch (err) {
        handleAuthError(err);
      } finally {
        setIsLoading(false);
      }
    },
    [handleAuthError, ensureClient]
  );

  /**
   * Sign up with email and password
   */
  const signupWithEmail = useCallback(
    async (
      email: string,
      password: string,
      name: string,
      onSuccess?: (verificationError: string | null) => void
    ): Promise<void> => {
      setIsLoading(true);
      setError("");
      if (!ensureClient()) return;

      try {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        const currentUser = credential.user;
        const { firstName, lastName } = splitPersonName(name);
        if (name) {
          await updateAuthProfile(currentUser, { displayName: name });
        }
        useAuthStore.getState().setAuthDetails({
          uid: currentUser.uid,
          authEmail: currentUser.email ?? email,
          authDisplayName: name,
          selectedName: name,
          authPhotoUrl: currentUser.photoURL ?? "",
          authEmailVerified: currentUser.emailVerified,
          authReady: true,
          authPending: false,
        });
        if (name) {
          await useProfileStore.getState().updateProfile({
            firstName,
            lastName,
            displayName: name,
            email,
            contactEmail: email,
          });
        }
        const idToken = await getIdToken(currentUser, true);
        await createServerSession(idToken);
        const verificationError = currentUser.emailVerified ? null : await sendVerification(currentUser);
        if (auth.currentUser !== currentUser) return;

        if (typeof window !== "undefined") {
          window.localStorage.setItem("generateEmail", email);
          window.localStorage.setItem("generateName", name);
        }

        onSuccess?.(verificationError);
      } catch (err) {
        handleAuthError(err);
      } finally {
        setIsLoading(false);
      }
    },
    [handleAuthError, ensureClient]
  );

  /**
   * Sign out the current user
   */
  const signOut = useCallback(
    async (onSuccess?: () => void): Promise<void> => {
      setIsLoading(true);
      setError("");

      try {
        // Expire the legacy client-readable auth cookie (the session cookie is httpOnly and cleared below).
        document.cookie = "authToken=; Max-Age=0; path=/";

        // 3. Clear localStorage auth artifacts
        if (typeof window !== "undefined") {
          window.localStorage.removeItem("ikigaiFinderEmail");
          window.localStorage.removeItem("ikigaiFinderName");
          window.localStorage.removeItem("ikigaiFinderRedirectPath");
          window.localStorage.removeItem("generateEmail");
          window.localStorage.removeItem("generateName");
        }

        // Sign out of Firebase before dropping the cookie, so a refresh cannot mint a new one.
        await firebaseSignOut(auth);
        await clearServerSession().catch(() => {});

        clearAuthDetails();
        useProfileStore.getState().resetProfile();
        useIkigaiStore.getState().resetIkigai();

        onSuccess?.();
      } catch {
        setError("An error occurred while signing out.");
      } finally {
        setIsLoading(false);
      }
    },
    [clearAuthDetails]
  );

  /**
   * Send a magic link for passwordless sign-in
   */
  const sendMagicLink = useCallback(
    async (email: string, name: string): Promise<boolean> => {
      if (!ensureClient()) return false;
      setIsLoading(true);
      setError("");

      const actionCodeSettings = (() => {
        const origin =
          typeof window !== "undefined" ? window.location.origin : "";
        const redirectPath =
          typeof window !== "undefined"
            ? window.localStorage.getItem("ikigaiFinderRedirectPath")
            : null;
        const safeRedirect = safeInternalPath(redirectPath);
        const url = `${origin}/loginfinish${
          safeRedirect ? `?redirect=${encodeURIComponent(safeRedirect)}` : ""
        }`;

        return {
          url,
          handleCodeInApp: true,
        };
      })();

      try {
        await sendSignInLinkToEmail(auth, email, actionCodeSettings);

        if (typeof window !== "undefined") {
          window.localStorage.setItem("ikigaiFinderEmail", email);
          window.localStorage.setItem("ikigaiFinderName", name);
        }

        setAuthDetails({ authPending: true });
        return true;
      } catch (err) {
        handleAuthError(err);
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [handleAuthError, setAuthDetails, ensureClient]
  );

  /**
   * Send a password reset email
   */
  const resetPassword = useCallback(
    async (email: string): Promise<boolean> => {
      if (!email) {
        setError("Please enter your email to reset your password.");
        return false;
      }

      setIsLoading(true);
      setError("");
      if (!ensureClient()) return false;

      try {
        await sendPasswordResetEmail(auth, email);
        return true;
      } catch (err) {
        handleAuthError(err);
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [handleAuthError, ensureClient]
  );

  return {
    isLoading,
    error,
    clearError,
    signInWithGoogle,
    loginWithEmail,
    signupWithEmail,
    signOut,
    sendMagicLink,
    resetPassword,
  };
}
