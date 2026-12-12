import type { FirebaseApp } from "firebase/app";
import type { Analytics } from "firebase/analytics";
import { getFirebaseApp, hasClientConfig } from "@/firebase/firebaseClient";
import { readAnalyticsConsent } from "@/utils/analyticsConsent";
import { pageViewParams, shouldCollectAnalytics } from "@/utils/analyticsPage";

type AnalyticsSdk = typeof import("firebase/analytics");

const journeyEvents = [
  "reflection_started", "map_completed", "results_requested", "futures_revealed",
  "purpose_chosen", "experiment_started", "reflection_logged", "portrait_shared",
  "friend_invite_created", "friend_invite_shared",
] as const;
type JourneyEvent = (typeof journeyEvents)[number];

const quickPath = "/ikigai-finder/quick";
const sourceKey = "ikigai:journey-source";
const pages = new Set([
  "/", "/about", "/dashboard", "/forgot-password", "/generate-ikigai",
  "/generate-ikigai/card", "/generate-ikigai/report", "/ikigai-finder", quickPath, "/ikigai/shared",
  "/login", "/loginfinish", "/logout", "/privacy-policy", "/profile", "/signup",
  "/support", "/terms-conditions",
]);

let analyticsPromise: Promise<Analytics | null> | null = null;
let analyticsSdk: AnalyticsSdk | null = null;
let lastLoggedPage: string | null = null;
let friendStarted = false;

function canCollect(): boolean {
  try {
    return typeof window !== "undefined" &&
      !/^\/pick(?:\/|$)/.test(window.location.pathname) && readAnalyticsConsent();
  } catch {
    return false;
  }
}

/**
 * Load Firebase Analytics once consent and the existing measurement id are present.
 * Resolves to null when analytics must stay off or the browser cannot run it.
 */
export function startAnalytics(): Promise<Analytics | null> {
  const firebaseApp = getFirebaseApp();
  if (
    !firebaseApp ||
    !shouldCollectAnalytics({
      hasConsent: canCollect(),
      measurementId: firebaseApp.options.measurementId,
      hasClientConfig,
    })
  ) {
    return Promise.resolve(null);
  }

  analyticsPromise ??= loadAnalytics(firebaseApp).catch((error: unknown) => {
    analyticsPromise = null;
    console.warn("Firebase Analytics did not start", error);
    return null;
  });
  return analyticsPromise;
}

async function loadAnalytics(firebaseApp: FirebaseApp): Promise<Analytics | null> {
  const sdk = await import("firebase/analytics");
  if (!(await sdk.isSupported())) return null;
  if (!canCollect()) {
    analyticsPromise = null;
    return null;
  }
  // gtag otherwise attaches the current URL, referrer and title even to custom events.
  sdk.initializeAnalytics(firebaseApp, {
    config: {
      send_page_view: false,
      page_location: "(not set)",
      page_referrer: "(not set)",
      page_title: "Ikigai Finder",
    },
  });
  const analytics = sdk.getAnalytics(firebaseApp);
  analyticsSdk = sdk;
  return analytics;
}

function log(
  analytics: Analytics,
  event: JourneyEvent | "friend_started" | "page_view",
  params: Record<string, string>
) {
  try {
    analyticsSdk?.logEvent<string>(analytics, event, params);
  } catch {
    // Measurement must not interrupt the journey.
  }
}

function journeySource(analytics: Analytics, fromFriend: boolean) {
  try {
    if (window.sessionStorage.getItem(sourceKey) === "friend") return "friend";
    if (fromFriend) window.sessionStorage.setItem(sourceKey, "friend");
  } catch {
    // Without session storage, only the marked landing can be attributed.
  }
  if (!fromFriend) return "other";
  if (!friendStarted) {
    friendStarted = true;
    log(analytics, "friend_started", { journey_source: "friend" });
  }
  return "friend";
}

function isFriendStart(pathname: string, search: string) {
  return pathname === quickPath && new URLSearchParams(search).get("via") === "friend";
}

/** Only named milestones, never caller-supplied event data. */
export async function trackJourney(event: JourneyEvent): Promise<void> {
  if (!journeyEvents.includes(event) || !canCollect()) return;
  const fromFriend = isFriendStart(window.location.pathname, window.location.search);
  const analytics = await startAnalytics();
  if (!analytics || !canCollect()) return;
  const source = journeySource(analytics, fromFriend);
  log(analytics, event, { journey_source: source });
}

/** Use static route labels, never arbitrary query strings, account IDs or document titles. */
export function logAnalyticsPageView(
  analytics: Analytics,
  pathname: string,
  search: string
): void {
  if (!analyticsSdk || !canCollect()) return;
  const page = pathname.startsWith("/ikigai/") ? "/ikigai/shared" : pathname;
  if (!pages.has(page)) return;
  if (isFriendStart(pathname, search)) journeySource(analytics, true);
  const step = page === "/ikigai-finder" && new URLSearchParams(search).get("step");
  const path = step && /^[1-4]$/.test(step) ? `${page}?step=${step}` : page;
  if (path === lastLoggedPage) return;
  lastLoggedPage = path;
  log(analytics, "page_view", pageViewParams(path, "", { origin: window.location.origin, title: path }));
}
