import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanupRateLimiter } from "./rateLimit";
import { requestVerificationEmail, sendVerificationReminders } from "./verificationEmail";

const { requireAuth, getUser, getUsers, generateEmailVerificationLink, request } = vi.hoisted(() => ({
  requireAuth: vi.fn(), getUser: vi.fn(), getUsers: vi.fn(), generateEmailVerificationLink: vi.fn(),
  request: vi.fn<typeof fetch>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth }));
vi.mock("@/firebase/firebaseAdmin", () => ({
  adminAuth: { getUser, getUsers, generateEmailVerificationLink }, adminDb: {},
}));

const member = { uid: "member", email: "member@example.org", emailVerified: false, disabled: false };
const reviewed = [{ uid: member.uid, expectedEmail: member.email }];
const receipt = { id: "b03bd1c7-64c0-46e0-8653-c508506ce4a7" };

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "test-only");
  vi.stubEnv("ADMIN_UID", "reviewer");
  vi.stubGlobal("fetch", request);
  requireAuth.mockResolvedValue({ uid: member.uid });
  getUser.mockResolvedValue(member);
  getUsers.mockResolvedValue({ users: [member] });
  generateEmailVerificationLink.mockImplementation(async (email) => `https://example.org/action?mode=verifyEmail&oobCode=test-${email}`);
  request.mockImplementation(async () => Response.json(receipt));
});

afterEach(() => {
  cleanupRateLimiter();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("sends the signed-in user a branded Firebase link without returning it to the browser", async () => {
  expect(await requestVerificationEmail(member.uid)).toEqual({ sent: true });
  expect(getUser).toHaveBeenCalledWith(member.uid);
  expect(generateEmailVerificationLink).toHaveBeenCalledWith(member.email, { url: expect.stringMatching(/\/dashboard$/) });
  const [url, options] = request.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails");
  expect(JSON.parse(String(options?.body))).toMatchObject({
    from: "Ikigai Finder <steve@ikigaifinder.ai>", to: [member.email],
    text: expect.stringContaining("&oobCode=test-member"), html: expect.stringContaining("&amp;oobCode=test-member"),
  });
});

it("denies missing sessions, account mismatches and already verified or disabled accounts", async () => {
  requireAuth.mockRejectedValueOnce(new Error("signed out"));
  expect(await requestVerificationEmail(member.uid)).toHaveProperty("error");
  expect(await requestVerificationEmail("other")).toHaveProperty("error");
  expect(getUser).not.toHaveBeenCalled();
  for (const change of [{ disabled: true }, { emailVerified: true }, { email: undefined }, { email: "none@example.invalid" }]) {
    getUser.mockResolvedValueOnce({ ...member, ...change });
    expect(await requestVerificationEmail(member.uid)).toHaveProperty("error");
  }
  expect(generateEmailVerificationLink).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it("uses Firebase delivery only when Resend is not configured, never after uncertain acceptance", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  expect(await requestVerificationEmail(member.uid)).toEqual({ useFirebase: true });
  expect(request).not.toHaveBeenCalled();
  vi.stubEnv("RESEND_API_KEY", "test-only");
  cleanupRateLimiter();
  request.mockRejectedValueOnce(new Error("provider error containing private data"));
  expect(await requestVerificationEmail(member.uid)).toEqual({ error: expect.stringContaining("couldn’t send") });
  expect(request).toHaveBeenCalledOnce();
});

it("limits self-service to one request per minute and five per day", async () => {
  vi.useFakeTimers();
  for (let i = 0; i < 5; i++) {
    expect(await requestVerificationEmail(member.uid)).toEqual({ sent: true });
    expect(await requestVerificationEmail(member.uid)).toHaveProperty("error");
    vi.advanceTimersByTime(61_000);
  }
  expect(await requestVerificationEmail(member.uid)).toHaveProperty("error");
  expect(request).toHaveBeenCalledTimes(5);
});

it("requires admin and rejects oversized groups and custom content", async () => {
  expect(await sendVerificationReminders(reviewed)).toHaveProperty("error");
  requireAuth.mockResolvedValue({ uid: "reviewer" });
  expect(await sendVerificationReminders(Array(101).fill(reviewed[0]))).toHaveProperty("error");
  const crafted = [{ ...reviewed[0], message: "custom" }];
  expect(await sendVerificationReminders(crafted)).toHaveProperty("error");
  expect(getUsers).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it("rechecks reviewed accounts, isolates recipient links, handles failures and limits reminders to one daily", async () => {
  vi.useFakeTimers();
  requireAuth.mockResolvedValue({ uid: "reviewer" });
  const other = { ...member, uid: "other", email: "other@example.org" };
  const users = [member, other, ...["verified", "disabled", "changed", "failed"].map((uid) => ({
    ...member, uid, email: `${uid}@example.org`, emailVerified: uid === "verified", disabled: uid === "disabled",
  }))];
  const targets = users.map(({ uid, email }) => ({ uid, expectedEmail: uid === "changed" ? "old@example.org" : email }));
  getUsers.mockResolvedValue({ users });
  generateEmailVerificationLink.mockImplementation(async (email) => {
    if (email === "failed@example.org") throw new Error("unavailable");
    return `https://example.org/action?code=test-${email}`;
  });
  request.mockResolvedValueOnce(Response.json({ data: [receipt, receipt] }));
  expect(await sendVerificationReminders([...targets, ...reviewed])).toEqual({ accepted: 2, skipped: 4, failed: 1 });
  const [url, options] = request.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails/batch");
  const messages = JSON.parse(String(options?.body));
  for (const [index, person] of [member, other].entries()) {
    expect(messages[index].to).toEqual([person.email]);
    expect(messages[index].text).toContain(`test-${person.email}`);
    expect(JSON.stringify(messages[index])).not.toContain(users[1 - index].email);
  }
  vi.advanceTimersByTime(61_000);
  expect(await sendVerificationReminders(reviewed)).toEqual({ accepted: 0, skipped: 1, failed: 0 });
  expect(request).toHaveBeenCalledOnce();
});
