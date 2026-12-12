import { getCookieConsentValue } from "react-cookie-consent";

// The old “Got it” acknowledgment was not an explicit analytics choice.
export const COOKIE_CONSENT_NAME = "ikigai-analytics-consent";

const listeners = new Set<() => void>();

export function subscribeAnalyticsConsent(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** Notify subscribers after the banner stores either choice. */
export function notifyAnalyticsConsent(): void {
  for (const listener of listeners) listener();
}

export function readAnalyticsConsent(): boolean {
  return getCookieConsentValue(COOKIE_CONSENT_NAME) === "true";
}
