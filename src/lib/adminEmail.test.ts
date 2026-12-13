import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareAdminEmail, sendAdminEmail } from "./adminEmail";
import { resetRateLimit } from "./rateLimit";

const { requireAuth, getUser, getAll, request } = vi.hoisted(() => ({
  requireAuth: vi.fn(), getUser: vi.fn(), getAll: vi.fn(), request: vi.fn<typeof fetch>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth }));
vi.mock("@/firebase/firebaseAdmin", () => ({ adminAuth: { getUser }, adminDb: { doc: (path: string) => path, getAll } }));

const email = "member@example.org";
const account = { uid: "member", email, emailVerified: true, disabled: false };
const draft = { uid: account.uid, expectedEmail: email, subject: " Account update ", message: "First line\nSecond line" };
const id = "b03bd1c7-64c0-46e0-8653-c508506ce4a7";

beforeEach(() => {
  vi.stubEnv("ADMIN_UID", "admin");
  vi.stubEnv("RESEND_API_KEY", "test-only");
  vi.stubGlobal("fetch", request);
  requireAuth.mockResolvedValue({ uid: "admin" });
  getUser.mockResolvedValue(account);
  request.mockImplementation(async () => Response.json({ id }));
  resetRateLimit("admin-email");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("requires the configured admin for both preparation and sending", async () => {
  for (const uid of [null, "member", "admin"]) {
    if (!uid) requireAuth.mockRejectedValue(new Error("expired"));
    else requireAuth.mockResolvedValue({ uid });
    if (uid === "admin") vi.stubEnv("ADMIN_UID", "");
    expect(await prepareAdminEmail(account.uid)).toHaveProperty("error");
    expect(await sendAdminEmail(draft)).toHaveProperty("error");
  }
  expect(getUser).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it("allows preview without a key but never contacts Resend", async () => {
  vi.stubEnv("RESEND_API_KEY", " ");
  expect(await prepareAdminEmail(account.uid)).toEqual({ email, configured: false });
  expect(await sendAdminEmail(draft)).toHaveProperty("error");
  expect(request).not.toHaveBeenCalled();
});

it("rechecks the live, verified Firebase account at send time", async () => {
  expect(await prepareAdminEmail(account.uid)).toEqual({ email, configured: true });
  expect(request).not.toHaveBeenCalled();
  for (const change of [{ disabled: true }, { emailVerified: false }, { email: undefined }, { email: "other@example.org" }]) {
    getUser.mockResolvedValueOnce({ ...account, ...change });
    expect(await sendAdminEmail(draft)).toHaveProperty("error");
  }
  getUser.mockRejectedValueOnce(new Error("deleted"));
  expect(await sendAdminEmail(draft)).toHaveProperty("error");
  expect(request).not.toHaveBeenCalled();
});

it("rejects routing overrides, blank or oversized drafts and multiline subjects", async () => {
  for (const change of [
    { to: email }, { from: email }, { reply_to: email }, { bcc: email }, { subject: "Update\r\ncc: other@example.org" },
    { subject: " " }, { subject: "a".repeat(161) }, { message: " " }, { message: "a".repeat(10001) },
  ]) {
    expect(await sendAdminEmail({ ...draft, ...change })).toHaveProperty("error");
  }
  expect(getUser).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it("sends one plain-text message from Steve and reuses the same key after a lost response", async () => {
  request.mockRejectedValueOnce(new Error("timeout"));
  expect(await sendAdminEmail(draft)).toHaveProperty("error");
  expect(request).toHaveBeenCalledOnce();
  expect(await sendAdminEmail(draft)).toEqual({ id });
  expect(getUser).toHaveBeenCalledWith(account.uid);
  const [url, options] = request.mock.calls[1];
  expect(url).toBe("https://api.resend.com/emails");
  expect(options).toMatchObject({ method: "POST", headers: { Authorization: "Bearer test-only" } });
  expect(JSON.parse(String(options?.body))).toEqual({
    from: "steve@ikigaifinder.ai", to: [email], subject: draft.subject.trim(), text: draft.message,
  });
  const keys = () => request.mock.calls.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));
  expect(keys()[0]).toMatch(/^ikigai-admin\/[a-f0-9]{64}$/);
  expect(keys()[1]).toBe(keys()[0]);
  await sendAdminEmail({ ...draft, message: "Follow-up" });
  expect(keys()[2]).not.toBe(keys()[0]);
  expect(getAll).not.toHaveBeenCalled();
});

it("resolves the Ikigai link using the current card and keeps private account IDs out of the email", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://ikigaifinder.ai");
  const linked = { ...draft, message: "Your page: {{ikigai_link}}" };
  for (const [published, image, path] of [
    [true, "generated/member/card.png", "/ikigai/member"],
    [false, "generated/member/card.png", "/my-ikigai"],
    [true, "generated/other/card.png", "/my-ikigai"],
    [true, undefined, "/my-ikigai"],
  ] as const) {
    getAll.mockResolvedValueOnce([{ get: (field: string) => field === "ikigaiSharableUrl" ? published : image }]);
    expect(await sendAdminEmail(linked)).toEqual({ id });
    expect(JSON.parse(String(request.mock.lastCall?.[1]?.body)).text).toBe(`Your page: https://ikigaifinder.ai${path}`);
  }
  expect(getAll).toHaveBeenCalledWith("ikigaiUsers/member/ikigai/main", { fieldMask: ["ikigaiCoverImage", "ikigaiSharableUrl"] });
  getAll.mockRejectedValueOnce(new Error("unavailable"));
  await sendAdminEmail(linked);
  expect(JSON.parse(String(request.mock.lastCall?.[1]?.body)).text).toBe("Your page: https://ikigaifinder.ai/my-ikigai");
});

it("never treats unconfirmed or rejected responses as successful or returns raw provider errors", async () => {
  for (const status of [200, 403, 429, 500]) {
    request.mockResolvedValueOnce(Response.json({ message: "sensitive" }, { status }));
    const result = await sendAdminEmail(draft);
    expect(result.error).toBeTruthy();
    if (status === 403) expect(result.error).toContain("ikigaifinder.ai");
    expect(result.error).not.toContain("sensitive");
  }
});

it("limits send attempts across recipients", async () => {
  for (let i = 0; i < 10; i++) await sendAdminEmail({ ...draft, subject: `Message ${i}` });
  expect((await sendAdminEmail({ ...draft, uid: "another" })).error).toContain("limited");
  expect(request).toHaveBeenCalledTimes(10);
});
