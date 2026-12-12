import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCookieConsentValue: vi.fn<(name?: string) => string | undefined>(),
  getAnalytics: vi.fn(),
  initializeAnalytics: vi.fn(),
  isSupported: vi.fn<() => Promise<boolean>>(async () => true),
  logEvent: vi.fn(),
  hasClientConfig: true,
  measurementId: "G-42WK03G34Y" as string | undefined,
}));

vi.mock("react-cookie-consent", () => ({
  getCookieConsentValue: mocks.getCookieConsentValue,
}));

vi.mock("firebase/analytics", () => ({
  getAnalytics: mocks.getAnalytics,
  initializeAnalytics: mocks.initializeAnalytics,
  isSupported: mocks.isSupported,
  logEvent: mocks.logEvent,
}));

vi.mock("@/firebase/firebaseClient", () => ({
  get hasClientConfig() {
    return mocks.hasClientConfig;
  },
  getFirebaseApp: () =>
    mocks.hasClientConfig
      ? { options: { measurementId: mocks.measurementId } }
      : null,
}));

const instance = { appName: "analytics" };

async function loadAnalyticsModule() {
  vi.resetModules();
  return import("./analytics");
}

describe("Firebase Analytics", () => {
  beforeEach(() => {
    const session = new Map<string, string>();
    vi.stubGlobal("window", {
      location: { pathname: "/", search: "", origin: "https://ikigaifinder.ai" },
      sessionStorage: {
        getItem: vi.fn((key: string) => session.get(key) ?? null),
        setItem: vi.fn((key: string, value: string) => session.set(key, value)),
      },
    });
    mocks.hasClientConfig = true;
    mocks.measurementId = "G-42WK03G34Y";
    mocks.getCookieConsentValue.mockReset();
    mocks.getCookieConsentValue.mockReturnValue(undefined);
    mocks.isSupported.mockReset();
    mocks.isSupported.mockResolvedValue(true);
    mocks.getAnalytics.mockReset();
    mocks.getAnalytics.mockReturnValue(instance);
    mocks.initializeAnalytics.mockReset();
    mocks.initializeAnalytics.mockReturnValue(instance);
    mocks.logEvent.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("does not call getAnalytics before consent", async () => {
    const { startAnalytics } = await loadAnalyticsModule();
    await expect(startAnalytics()).resolves.toBeNull();
    expect(mocks.isSupported).not.toHaveBeenCalled();
    expect(mocks.getAnalytics).not.toHaveBeenCalled();
    expect(mocks.initializeAnalytics).not.toHaveBeenCalled();
  });

  it.each([undefined, "false"])("does not treat a legacy acknowledgment as analytics consent (choice: %s)", async (choice) => {
    mocks.getCookieConsentValue.mockImplementation((name) => name === "ikigai-cookie-consent" ? "true" : choice);
    const { startAnalytics, trackJourney } = await loadAnalyticsModule();
    await expect(startAnalytics()).resolves.toBeNull();
    await trackJourney("reflection_started");
    expect(mocks.getCookieConsentValue).toHaveBeenCalledWith("ikigai-analytics-consent");
    expect(mocks.initializeAnalytics).not.toHaveBeenCalled();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("initializes with isSupported and getAnalytics after consent, without an automatic page view", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    const { startAnalytics } = await loadAnalyticsModule();
    const first = await startAnalytics();
    const second = await startAnalytics();
    expect(first).toBe(instance);
    expect(second).toBe(instance);
    expect(mocks.isSupported).toHaveBeenCalledTimes(1);
    expect(mocks.initializeAnalytics).toHaveBeenCalledTimes(1);
    expect(mocks.initializeAnalytics).toHaveBeenCalledWith(
      { options: { measurementId: "G-42WK03G34Y" } },
      {
        config: {
          send_page_view: false,
          page_location: "(not set)",
          page_referrer: "(not set)",
          page_title: "Ikigai Finder",
        },
      }
    );
    expect(mocks.getAnalytics).toHaveBeenCalledTimes(1);
    expect(mocks.getAnalytics).toHaveBeenCalledWith({
      options: { measurementId: "G-42WK03G34Y" },
    });
  });

  it("retries after a failed load", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    mocks.isSupported.mockRejectedValueOnce(new Error("blocked"));
    const { startAnalytics } = await loadAnalyticsModule();
    await expect(startAnalytics()).resolves.toBeNull();
    await expect(startAnalytics()).resolves.toBe(instance);
    expect(mocks.getAnalytics).toHaveBeenCalledTimes(1);
  });

  it("does not call getAnalytics when the browser cannot run analytics", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    mocks.isSupported.mockResolvedValue(false);
    const { startAnalytics } = await loadAnalyticsModule();
    await expect(startAnalytics()).resolves.toBeNull();
    expect(mocks.getAnalytics).not.toHaveBeenCalled();
  });

  it("does not call getAnalytics without the measurement id", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    mocks.measurementId = " ";
    const { startAnalytics } = await loadAnalyticsModule();
    await expect(startAnalytics()).resolves.toBeNull();
    expect(mocks.getAnalytics).not.toHaveBeenCalled();
  });

  it("logs only known routes and valid steps, without IDs, referrers, titles or arbitrary queries", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    vi.stubGlobal("document", { title: "private statement", referrer: "/pick/secret" });
    const { startAnalytics, logAnalyticsPageView } = await loadAnalyticsModule();
    const analytics = await startAnalytics();
    if (!analytics) throw new Error("expected analytics");
    logAnalyticsPageView(analytics, "/ikigai-finder", "step=2&answer=private");
    logAnalyticsPageView(analytics, "/ikigai-finder", "step=2");
    logAnalyticsPageView(analytics, "/ikigai-finder", "step=private");
    logAnalyticsPageView(analytics, "/generate-ikigai", "via=friend");
    logAnalyticsPageView(analytics, "/ikigai/private-uid", "token=secret");
    logAnalyticsPageView(analytics, "/pick/secret", "");
    logAnalyticsPageView(analytics, "/unknown/private", "");
    const paths = ["/ikigai-finder?step=2", "/ikigai-finder", "/generate-ikigai", "/ikigai/shared"];
    expect(mocks.logEvent.mock.calls).toEqual(paths.map((path) =>
      [instance, "page_view", { page_path: path, page_title: path, page_location: `https://ikigaifinder.ai${path}` }]
    ));
  });

  it("does not measure or store referrals without consent or on a ballot", async () => {
    const { trackJourney } = await loadAnalyticsModule();
    window.location.pathname = "/ikigai-finder/quick";
    window.location.search = "?via=friend";
    await trackJourney("reflection_started");
    mocks.getCookieConsentValue.mockReturnValue("true");
    window.location.pathname = "/pick/secret";
    await trackJourney("reflection_started");
    expect(mocks.isSupported).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem).not.toHaveBeenCalled();
    expect(window.sessionStorage.setItem).not.toHaveBeenCalled();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("checks the route again after loading and consent even after initialization", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    const { trackJourney, startAnalytics } = await loadAnalyticsModule();
    const pending = trackJourney("purpose_chosen");
    window.location.pathname = "/pick/secret";
    await pending;
    expect(mocks.initializeAnalytics).not.toHaveBeenCalled();
    window.location.pathname = "/dashboard";
    await expect(startAnalytics()).resolves.toBe(instance);
    mocks.getCookieConsentValue.mockReturnValue("false");
    await trackJourney("experiment_started");
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("counts a friend start once per session and attributes milestones after navigation and reload", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    const { startAnalytics, logAnalyticsPageView, trackJourney } = await loadAnalyticsModule();
    const analytics = await startAnalytics();
    if (!analytics) throw new Error("expected analytics");
    const quick = "/ikigai-finder/quick";
    logAnalyticsPageView(analytics, quick, "via=friend&token=private");
    logAnalyticsPageView(analytics, quick, "via=friend");
    await trackJourney("reflection_started");
    const reloaded = await loadAnalyticsModule();
    await reloaded.trackJourney("map_completed");
    expect(window.sessionStorage.setItem).toHaveBeenCalledExactlyOnceWith("ikigai:journey-source", "friend");
    expect(mocks.logEvent.mock.calls).toEqual([
      [instance, "friend_started", { journey_source: "friend" }],
      [instance, "page_view", { page_path: quick, page_title: quick, page_location: `https://ikigaifinder.ai${quick}` }],
      [instance, "reflection_started", { journey_source: "friend" }],
      [instance, "map_completed", { journey_source: "friend" }],
    ]);
  });

  it("accepts only named milestones and never forwards query or stored values", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    window.location.pathname = "/ikigai-finder/quick";
    window.location.search = "?via=private";
    window.sessionStorage.setItem("ikigai:journey-source", "private");
    const { trackJourney } = await loadAnalyticsModule();
    // @ts-expect-error Also enforce the allowlist for untyped callers.
    await trackJourney("private");
    const events = [
      "results_requested", "futures_revealed", "purpose_chosen", "experiment_started",
      "reflection_logged", "portrait_shared", "friend_invite_created", "friend_invite_shared",
    ] as const;
    for (const event of events) await trackJourney(event);
    expect(mocks.logEvent.mock.calls).toEqual(events.map((event) =>
      [instance, event, { journey_source: "other" }]
    ));
  });

  it("tolerates blocked storage and logging, including a milestone before the page view", async () => {
    mocks.getCookieConsentValue.mockReturnValue("true");
    window.location.pathname = "/ikigai-finder/quick";
    window.location.search = "?via=friend";
    vi.mocked(window.sessionStorage.getItem).mockImplementation(() => { throw new Error("blocked"); });
    mocks.logEvent.mockImplementationOnce(() => { throw new Error("blocked"); });
    const { trackJourney } = await loadAnalyticsModule();
    await trackJourney("reflection_started");
    window.location.pathname = "/generate-ikigai";
    await trackJourney("futures_revealed");
    expect(mocks.logEvent.mock.calls).toEqual([
      [instance, "friend_started", { journey_source: "friend" }],
      [instance, "reflection_started", { journey_source: "friend" }],
      [instance, "futures_revealed", { journey_source: "other" }],
    ]);
  });
});
