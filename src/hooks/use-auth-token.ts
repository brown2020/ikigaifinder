"use client";

import { useEffect, useCallback, useRef, useState } from "react";
import { getIdToken, onAuthStateChanged, type User } from "firebase/auth";
import { useAuthStore } from "@/zustand/useAuthStore";
import { auth } from "@/firebase/firebaseClient";
import { updateUserDetailsInFirestore } from "@/services/userService";
import { isReactNativeWebView } from "@/utils/platform";
import { clearServerSession, createServerSession } from "@/lib/auth/session-client";
import { shouldClearSessionAfterRefreshError } from "@/lib/auth/session-refresh";

// ============================================================================
// Constants
// ============================================================================

const SESSION_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

// ============================================================================
// Types
// ============================================================================

interface UseAuthTokenOptions {
  /** Whether to periodically refresh the server session cookie */
  autoRefreshSession?: boolean;
}

interface UseAuthTokenReturn {
  /** Current user's UID */
  uid: string | undefined;
  /** Whether the auth state is still loading */
  isLoading: boolean;
  /** Any error that occurred during auth */
  error: Error | undefined;
  /** Manually refresh the auth token */
  refreshToken: () => Promise<void>;
}

// ============================================================================
// Hook Implementation
// ============================================================================

interface FirebaseUserState {
  user: User | null;
  isLoading: boolean;
  error?: Error;
}

function useFirebaseUser(): FirebaseUserState {
  const [state, setState] = useState<FirebaseUserState>({ user: null, isLoading: true });
  useEffect(
    () =>
      onAuthStateChanged(
        auth,
        (user) => setState({ user, isLoading: false }),
        (error) => setState({ user: null, isLoading: false, error })
      ),
    []
  );
  return state;
}

/**
 * Custom hook to bridge Firebase client auth -> server session cookie
 *
 * Handles:
 * - Creating an httpOnly server session cookie after sign-in
 * - Periodic session refresh (optional)
 * - Syncing auth state to Zustand store
 * - Syncing user details to Firestore
 */
export function useAuthToken(
  options: UseAuthTokenOptions = {}
): UseAuthTokenReturn {
  const {
    autoRefreshSession = true,
  } = options;

  const { user, isLoading, error } = useFirebaseUser();
  const setAuthDetails = useAuthStore((state) => state.setAuthDetails);
  const clearAuthDetails = useAuthStore((state) => state.clearAuthDetails);

  const refreshIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const epoch = useRef(0);
  const chain = useRef<Promise<unknown> | null>(null);

  /**
   * Create/refresh the server session cookie using the current Firebase ID token.
   * Calls are serialized so a refresh that started before sign-out cannot restore the cookie.
   */
  const refreshServerSession = useCallback(async (generation = epoch.current): Promise<void> => {
    const run = (chain.current ?? Promise.resolve()).then(async () => {
      const started = auth.currentUser;
      if (!started || generation !== epoch.current) return;
      const uid = started.uid;
      try {
        const idToken = await getIdToken(started, true);
        if (generation !== epoch.current || auth.currentUser?.uid !== uid) return;
        const { isAdmin } = await createServerSession(idToken);
        if (generation !== epoch.current || auth.currentUser?.uid !== uid) {
          await clearServerSession().catch(() => {});
          return;
        }
        useAuthStore.getState().setSessionAdmin(uid, isAdmin);
      } catch (err) {
        if (generation !== epoch.current || auth.currentUser?.uid !== uid) return;
        useAuthStore.getState().setSessionAdmin(uid, false);
        if (shouldClearSessionAfterRefreshError(err)) {
          await clearServerSession().catch(() => {});
          return;
        }
        const code = (err as { code?: unknown } | null)?.code;
        console.warn(`Failed to refresh server session (${typeof code === "string" ? code : "unknown"})`);
      }
    });
    chain.current = run.then(() => {}, () => {});
    return run;
  }, []);

  // Sync user state to Zustand and Firestore
  useEffect(() => {
    epoch.current += 1;
    const generation = epoch.current;
    if (user?.uid) {
      const authDetails = {
        uid: user.uid,
        authEmail: user.email ?? "",
        authDisplayName: user.displayName ?? "",
        authPhotoUrl: user.photoURL ?? "",
        authEmailVerified: user.emailVerified ?? false,
        authReady: true,
        authPending: false,
      };

      setAuthDetails(authDetails);

      // Sync to Firestore (fire and forget)
      updateUserDetailsInFirestore(authDetails, user.uid);

      // IMPORTANT: Create/refresh the server session cookie when user signs in.
      void refreshServerSession(generation);
    } else if (!isLoading) {
      clearAuthDetails();
      // Clear the cookie after in-flight refreshes. A newer signed-in user skips this.
      const run = (chain.current ?? Promise.resolve()).then(async () => {
        if (auth.currentUser) return;
        await clearServerSession().catch((err) => {
          console.error("Failed to clear server session on logout:", err instanceof Error ? err.name : "unknown");
        });
      });
      chain.current = run.then(() => {}, () => {});
    }
  }, [
    user,
    isLoading,
    setAuthDetails,
    clearAuthDetails,
    refreshServerSession,
  ]);

  // Include the new Firebase claims in the cookie through the same sign-out-safe queue.
  useEffect(() => useAuthStore.subscribe((next, previous) => {
    if (next.uid && next.uid === previous.uid && next.authEmailVerified && !previous.authEmailVerified) {
      void refreshServerSession();
    }
  }), [refreshServerSession]);

  // Optionally refresh the server session periodically for long-lived Firebase sessions.
  useEffect(() => {
    if (!autoRefreshSession) return;
    if (!user?.uid) return;
    if (isReactNativeWebView()) return;

    if (refreshIntervalRef.current) {
      clearInterval(refreshIntervalRef.current);
      refreshIntervalRef.current = null;
    }

    refreshIntervalRef.current = setInterval(() => {
      // Only refresh when visible to avoid background churn.
      if (document.visibilityState === "visible") {
        refreshServerSession();
      }
    }, SESSION_REFRESH_INTERVAL_MS);

    return () => {
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current);
        refreshIntervalRef.current = null;
      }
    };
  }, [autoRefreshSession, user?.uid, refreshServerSession]);

  return {
    uid: user?.uid,
    isLoading,
    error,
    refreshToken: refreshServerSession,
  };
}
