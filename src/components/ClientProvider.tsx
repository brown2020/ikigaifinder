"use client";

import { Suspense, useEffect, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Toaster } from "react-hot-toast";
import CookieConsent from "react-cookie-consent";
import { AnalyticsPageViews } from "@/components/analytics/AnalyticsPageViews";
import { useAuthStore, useInitializeStores } from "@/zustand";
import { useAuthToken } from "@/hooks/use-auth-token";
import { hasClientConfig } from "@/firebase/firebaseClient";
import {
  COOKIE_CONSENT_NAME,
  notifyAnalyticsConsent,
} from "@/utils/analyticsConsent";
import { isReactNativeWebView } from "@/utils/platform";
import ErrorBoundary from "./ErrorBoundary";

const AuthModal = dynamic(() => import("@/components/auth/AuthModal"), {
  ssr: false,
});

const noopSubscribe = () => () => {};
const consentButton = "rounded-full border border-border-strong px-3 py-2 font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

function AuthBootstrap(): null {
  useAuthToken();
  return null;
}

export function ClientProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const isRNWebView = useSyncExternalStore(noopSubscribe, isReactNativeWebView, () => false);
  useInitializeStores();
  useEffect(() => {
    if (!hasClientConfig) useAuthStore.getState().clearAuthDetails();
  }, []);

  return (
    <ErrorBoundary>
      {hasClientConfig ? <AuthBootstrap /> : null}
      {children}

      {!isRNWebView && (
        <div role="region" aria-label="Cookie consent">
          <CookieConsent
            buttonText="Accept"
            ariaAcceptLabel="Accept analytics cookies"
            enableDeclineButton
            declineButtonText="Decline"
            ariaDeclineLabel="Decline analytics cookies"
            cookieName={COOKIE_CONSENT_NAME}
            onAccept={notifyAnalyticsConsent}
            onDecline={notifyAnalyticsConsent}
            expires={365}
            disableStyles
            location="none"
            containerClasses="consent-banner fixed inset-x-3 z-50 mx-auto flex max-w-xl flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-sm text-foreground shadow-lg sm:flex-row sm:items-center"
            buttonWrapperClasses="flex shrink-0 justify-end gap-2"
            buttonClasses={consentButton}
            declineButtonClasses={consentButton}
            contentClasses="text-muted-foreground"
          >
            We use cookies for sign-in. May we also use Google Analytics to measure how people use the app?{" "}
            <Link href="/privacy-policy#cookies" className="text-primary underline">Privacy choices</Link>
          </CookieConsent>
        </div>
      )}

      <Suspense fallback={null}>
        <AnalyticsPageViews />
      </Suspense>

      <Toaster
        position="top-center"
        toastOptions={{
          duration: 4000,
          style: {
            background: "#1f1a17",
            color: "#faf7f2",
            borderRadius: "9999px",
            fontSize: "14px",
            padding: "10px 16px",
          },
          success: { iconTheme: { primary: "#2f8a6d", secondary: "#faf7f2" } },
          error: { iconTheme: { primary: "#e8836b", secondary: "#1f1a17" } },
        }}
      />

      <AuthModal />
    </ErrorBoundary>
  );
}

export default ClientProvider;
