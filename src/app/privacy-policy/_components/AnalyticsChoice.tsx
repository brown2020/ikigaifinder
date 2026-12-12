"use client";

import { useSyncExternalStore } from "react";
import { getCookieConsentValue, resetCookieConsentValue } from "react-cookie-consent";
import { Button } from "@/components/ui/Button";
import { COOKIE_CONSENT_NAME, subscribeAnalyticsConsent } from "@/utils/analyticsConsent";

function getChoice() {
  return getCookieConsentValue(COOKIE_CONSENT_NAME);
}

export default function AnalyticsChoice() {
  const choice = useSyncExternalStore(subscribeAnalyticsConsent, getChoice, () => undefined);
  if (choice === undefined) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-4 text-sm">
      <span>Analytics on this browser: {choice === "true" ? "accepted" : "declined"}</span>
      <Button size="sm" variant="neutral" onClick={() => {
        resetCookieConsentValue(COOKIE_CONSENT_NAME);
        // Unload the analytics SDK as well as clearing the stored preference.
        window.location.reload();
      }}>
        Reset analytics choice
      </Button>
    </div>
  );
}
