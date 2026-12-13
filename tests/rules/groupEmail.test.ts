import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { adminDb } from "@/firebase/firebaseAdmin";
import { previewGroupEmail, sendGroupEmail } from "@/lib/adminEmail";
import { journeyReminders } from "@/lib/journeyReminders";
import { GET, POST } from "@/app/api/unsubscribe/route";
import { resetRateLimit } from "@/lib/rateLimit";
import type { EmailAudience } from "@/lib/validation";

const { session, listUsers, getUsers, getUser, request } = vi.hoisted(() => ({
  session: { uid: "admin" },
  listUsers: vi.fn(), getUsers: vi.fn(), getUser: vi.fn(), request: vi.fn<typeof fetch>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth: async () => session }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { Firestore } = await import("firebase-admin/firestore");
  return {
    adminDb: new Firestore({ projectId: "demo-ikigaifinder", host: "127.0.0.1:8085", ssl: false }),
    adminAuth: { listUsers, getUsers, getUser },
  };
});

const account = (uid: string) => ({
  uid, email: `${uid}@example.org`, emailVerified: true, disabled: false,
  metadata: { creationTime: "2020-01-01", lastSignInTime: "2021-01-01" },
});
const first = account("first");
const second = account("second");
const all: EmailAudience = {
  kind: "notice", inactive: "any", purpose: "any", moonshot: "any", image: "any", card: "any", published: "any",
};
const draft = {
  audience: all, subject: " Service update ", message: " Your account is ready. ",
  recipients: [first, second].map(({ uid, email }) => ({ uid, expectedEmail: email })),
};
const unsubscribe = (url: string) => POST(new Request(url, { method: "POST" }));

beforeEach(() => {
  vi.resetAllMocks();
  session.uid = "admin";
  vi.stubEnv("ADMIN_UID", "admin");
  vi.stubEnv("RESEND_API_KEY", "test-only");
  vi.stubGlobal("fetch", request);
  resetRateLimit("admin-email");
  listUsers.mockImplementation(async (_, token) => token ? { users: [second] } : { users: [first], pageToken: "next" });
  getUsers.mockImplementation(async (ids: { uid: string }[]) => ({ users: ids.map(({ uid }) => account(uid)) }));
  getUser.mockImplementation(async (uid: string) => account(uid));
  request.mockImplementation(async (_, init) => Response.json({
    data: JSON.parse(String(init?.body)).map(() => ({ id: randomUUID() })),
  }));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await adminDb.terminate();
});

it("limits previews and sends to the admin and rejects malformed audiences and oversized batches", async () => {
  session.uid = "first";
  expect(await previewGroupEmail(all)).toHaveProperty("error");
  expect(await sendGroupEmail(draft)).toHaveProperty("error");
  session.uid = "admin";
  expect(await previewGroupEmail({ ...all, inactive: "0" } as unknown as EmailAudience)).toHaveProperty("error");
  expect(await sendGroupEmail({ ...draft, recipients: Array(101).fill(draft.recipients[0]) })).toHaveProperty("error");
  expect(await sendGroupEmail({ ...draft, subject: "Hello\nbcc: someone" })).toHaveProperty("error");
  expect(listUsers).not.toHaveBeenCalled();
  expect(getUsers).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it("includes every page, counts exclusions and never sends during preview", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  listUsers.mockResolvedValueOnce({ users: [
    first, { ...first, uid: "other", email: first.email.toUpperCase() },
    { ...first, uid: "disabled", disabled: true }, { ...first, uid: "unverified", emailVerified: false },
  ], pageToken: "next" });
  expect(await previewGroupEmail(all)).toEqual({
    configured: false, matching: 5, unavailable: 2, duplicate: 1, notSubscribed: 0, recipients: draft.recipients,
  });
  expect(await sendGroupEmail(draft)).toHaveProperty("error");
  expect(request).not.toHaveBeenCalled();
});

it("combines inactivity, purpose, Moonshot, AI background, saved card and publication without exposing private data", async () => {
  await adminDb.doc("ikigaiUsers/first/ikigai/main").set({
    ikigaiSelected: { ikigai: "Private statement" }, ikigaiCoverImage: "generated/first/card.png",
    ikigaiSharableUrl: true, updatedAt: new Date("2022-01-01"),
  });
  await adminDb.doc("ikigaiUsers/second/settings/profile").set({ profile: { purposeId: "p", moonshotId: "m" } });
  await adminDb.doc("ikigaiUsers/second/ikigai/main").set({ ikigaiImage: "generated/second/ai.png", updatedAt: new Date() });
  const filter = { ...all, inactive: "30", purpose: "yes", moonshot: "no", image: "no", card: "yes", published: "yes" } as const;
  const preview = await previewGroupEmail(filter);
  expect(preview).toMatchObject({ matching: 1, recipients: [draft.recipients[0]] });
  expect(JSON.stringify(preview)).not.toContain("Private statement");
  expect(await previewGroupEmail({ ...all, inactive: "30" })).toMatchObject({ matching: 1 });
  expect(await previewGroupEmail({ ...all, purpose: "yes", moonshot: "yes", image: "yes", card: "no" }))
    .toMatchObject({ matching: 1, recipients: [draft.recipients[1]] });
  await adminDb.doc("ikigaiUsers/first").set({ lastSignIn: new Date() });
  expect(await sendGroupEmail({ ...draft, audience: filter })).toEqual({ accepted: 0 });
  listUsers.mockResolvedValueOnce({ users: [{ ...account("unknown"), metadata: {} }] });
  expect(await previewGroupEmail({ ...all, inactive: "7" })).toMatchObject({ matching: 0 });
  expect(request).not.toHaveBeenCalled();
});

it("sends separate messages, rechecks account changes and keeps the reviewed batch key on retry", async () => {
  request.mockRejectedValueOnce(new Error("timeout"));
  expect(await sendGroupEmail(draft)).toHaveProperty("error");
  const [url, options] = request.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails/batch");
  expect(JSON.parse(String(options?.body))).toEqual([first, second].map(({ email }) => ({
    from: "steve@ikigaifinder.ai", to: [email], subject: "Service update", text: "Your account is ready.",
  })));
  getUsers.mockResolvedValueOnce({ users: [{ ...first, email: "new@example.org" }, second] });
  expect(await sendGroupEmail(draft)).toEqual({ accepted: 1 });
  const headers = request.mock.calls.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));
  expect(headers[0]).toBeTruthy();
  expect(headers[1]).toEqual(headers[0]);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject([{ to: [second.email] }]);
  getUsers.mockResolvedValueOnce({ users: [{ ...first, disabled: true }, { ...second, emailVerified: false }] });
  expect(await sendGroupEmail(draft)).toEqual({ accepted: 0 });
  request.mockResolvedValueOnce(Response.json({ data: [{ id: randomUUID() }] }));
  expect(await sendGroupEmail(draft)).toHaveProperty("error");
});

it("personalizes an unfiltered batch for each public card and uses a session-only destination otherwise", async () => {
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://ikigaifinder.ai");
  const recipients = ["alpha", "bravo", "private", "unfinished"].map((uid) => ({ uid, expectedEmail: account(uid).email }));
  for (const { uid } of recipients.slice(0, 3)) {
    await adminDb.doc(`ikigaiUsers/${uid}/ikigai/main`).set({
      ikigaiCoverImage: `generated/${uid}/card.png`, ikigaiSharableUrl: uid !== "private",
    });
  }
  expect(await sendGroupEmail({ ...draft, recipients, message: "View: {{ikigai_link}}" })).toEqual({ accepted: 4 });
  const messages = JSON.parse(String(request.mock.calls[0][1]?.body));
  for (const [i, { uid, expectedEmail }] of recipients.entries()) {
    const path = i < 2 ? `/ikigai/${uid}` : "/my-ikigai";
    expect(messages).toContainEqual(expect.objectContaining({
      to: [expectedEmail], text: `View: https://ikigaifinder.ai${path}`,
    }));
  }
});

it("requires opt-in for reminders, never exposes the unsubscribe token in previews, and respects withdrawal", async () => {
  const audience = { ...all, kind: "reminder" } as const;
  const reminder = { ...draft, audience, message: "Your page: {{ikigai_link}}" };
  session.uid = "first";
  await expect(journeyReminders(true, "second")).rejects.toThrow();
  expect(await journeyReminders()).toMatchObject({ enabled: false });
  await journeyReminders(true, "first");
  expect(await journeyReminders()).toMatchObject({ enabled: true });
  session.uid = "admin";
  const preview = await previewGroupEmail(audience);
  expect(preview).toMatchObject({ notSubscribed: 1, recipients: [draft.recipients[0]] });
  expect(await sendGroupEmail(reminder)).toEqual({ accepted: 1 });
  const [mail] = JSON.parse(String(request.mock.calls[0][1]?.body));
  const url = mail.headers["List-Unsubscribe"].slice(1, -1);
  expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  expect(mail.text).toContain(url);
  expect(mail.text).not.toContain("{{ikigai_link}}");
  expect(mail.text).toContain("190 W Amado Rd");
  expect(JSON.stringify(preview)).not.toContain(new URL(url).searchParams.get("token"));
  expect(GET().status).toBe(200);
  expect((await unsubscribe("https://example.org/?token=invalid")).status).toBe(400);
  expect(await previewGroupEmail(audience)).toMatchObject({ notSubscribed: 1 });
  expect((await unsubscribe(url)).status).toBe(200);
  expect((await unsubscribe(url)).status).toBe(200);
  expect(await sendGroupEmail(reminder)).toEqual({ accepted: 0 });
  expect(request).toHaveBeenCalledOnce();
});

it("does not transfer subscriptions to a new address or treat legacy offers as reminder consent", async () => {
  session.uid = "subscriber";
  await adminDb.doc("ikigaiUsers/subscriber").set({ offersOptIn: true });
  expect(await journeyReminders()).toMatchObject({ enabled: false });
  await journeyReminders(true, "subscriber");
  const changed = { ...account("subscriber"), email: "replacement@example.org" };
  getUser.mockResolvedValueOnce(changed);
  expect(await journeyReminders()).toMatchObject({ enabled: false });
  session.uid = "admin";
  listUsers.mockResolvedValueOnce({ users: [changed] });
  expect(await previewGroupEmail({ ...all, kind: "reminder" })).toMatchObject({ notSubscribed: 1, recipients: [] });
  session.uid = "subscriber";
  await journeyReminders(false, "subscriber");
  expect(await journeyReminders()).toMatchObject({ enabled: false });
});
