import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { adminDb } from "@/firebase/firebaseAdmin";
import { POST } from "@/app/api/admin/users/route";
import { GET } from "@/app/api/admin/users/[uid]/cover/route";

const { session, accounts, read, list } = vi.hoisted(() => ({
  session: { uid: null as string | null },
  accounts: [
    { uid: "new", emailVerified: true, metadata: {}, providerData: [] },
    {
      uid: "sam", email: "sam@example.org", emailVerified: true, disabled: true,
      metadata: { creationTime: "2026-01-10" }, providerData: [{ providerId: "google.com" }],
      passwordHash: "never-return-this",
    },
  ],
  read: vi.fn(), list: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ getOptionalServerUid: async () => session.uid }));
vi.mock("@/lib/mediaRead", () => ({ readStoredObject: read }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { Firestore } = await import("firebase-admin/firestore");
  return {
    adminDb: new Firestore({ projectId: "demo-ikigaifinder", host: "127.0.0.1:8085", ssl: false }),
    adminAuth: {
      listUsers: list,
      getUsers: async ([{ uid }]: [{ uid: string }]) => ({ users: accounts.filter((user) => uid === user.uid) }),
    },
  };
});
const request = (body: object) => POST(new Request("http://localhost/api/admin/users", { method: "POST", body: JSON.stringify(body) }));
const preview = () => GET(new Request("http://localhost"), { params: Promise.resolve({ uid: "sam" }) });
const card = adminDb.doc("ikigaiUsers/sam/ikigai/main");

beforeAll(async () => {
  vi.stubEnv("ADMIN_UID", "admin");
  list.mockImplementation(async (_size, token) => token ? { users: [accounts[1]] } : { users: [accounts[0]], pageToken: "more" });
  await adminDb.doc("ikigaiUsers/former").set({ authDisplayName: "Pat" });
  await adminDb.doc("ikigaiUsers/new/settings/profile").set({ profile: { email: "fallback@example.org" } });
  await adminDb.doc("ikigaiUsers/sam/settings/profile").set({
    profile: { firstName: "Sam", lastName: "Smith", contactEmail: "work@example.com", answers: ["private"] },
  });
  await card.set({
    ikigaiSelected: { ikigai: "Teach." }, ikigaiCoverImage: "generated/sam/card.png",
    ikigaiSharableUrl: false, ikigaiReport: { summary: "private" }, answers: ["private"],
  });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await adminDb.terminate();
});

it("denies signed-out and non-admin requests, and fails closed without configuration", async () => {
  for (const uid of [null, "sam", "admin"]) {
    session.uid = uid;
    if (uid === "admin") vi.stubEnv("ADMIN_UID", "");
    expect((await request({})).status).toBe(403);
    expect((await request({ uid: "sam" })).status).toBe(403);
    expect((await preview()).status).toBe(403);
  }
  expect(list).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  vi.stubEnv("ADMIN_UID", "admin");
});

it("joins paged Auth accounts with private summaries, reads details on demand and reports refresh failures", async () => {
  session.uid = "admin";
  const response = await request({});
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const page = await response.json();
  expect(page).toMatchObject({ total: 2, users: [
    { name: "Sam Smith", state: "Disabled", emailVerified: true, statementSaved: true, imageSaved: true, cardFormat: "legacy", published: false },
    { uid: "new", email: "fallback@example.org", emailVerified: false, statementSaved: false, cardFormat: null },
  ] });
  expect(await (await request({ q: "sam@" })).json()).toMatchObject({
    matching: 1, users: [{ uid: "sam", email: "sam@example.org", emailVerified: true, state: "Disabled" }],
  });
  expect(await (await request({ format: "legacy", published: "no" })).json()).toMatchObject({
    matching: 1, users: [{ uid: "sam" }],
  });
  expect(JSON.stringify(page)).not.toMatch(/never-return-this|Teach\.|work@|card\.png|private/);
  expect(await (await request({ source: "orphan", q: "Pat" })).json()).toMatchObject({
    users: [{ uid: "former", state: "Auth account missing" }],
  });
  expect(list).toHaveBeenCalledTimes(2);
  const details = await (await request({ uid: "sam" })).json();
  expect(details).toMatchObject({ providers: ["google.com"], contactEmail: "work@example.com", statement: "Teach.", preview: "/api/admin/users/sam/cover" });
  expect(JSON.stringify(details)).not.toMatch(/never-return-this|private|card\.png/);
  list.mockRejectedValueOnce(new Error());
  expect(await (await request({ refresh: true })).json()).toMatchObject({ stale: true, synced: page.synced });
});

it("serves only the requested user's current saved card without shared caching", async () => {
  session.uid = "admin";
  read.mockResolvedValue({ ok: true, body: { bytes: Buffer.from("card"), contentType: "image/png" } });
  const response = await preview();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.text()).toBe("card");
  expect(read).toHaveBeenCalledWith("generated/sam/card.png");
  for (const path of ["generated/other/card.png", "users/sam/profile.png", "https://example.com/other"]) {
    await card.update({ ikigaiCoverImage: path });
    expect((await preview()).status).toBe(404);
  }
  expect(read).toHaveBeenCalledOnce();
});
