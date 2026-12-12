import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/users/[uid]/render/route";
import { adminBucket, adminDb } from "@/firebase/firebaseAdmin";
import { cardRenderPlan } from "@/lib/cardRenders";
import { galleryPage, reviewCard, savedCard, versionOf } from "@/lib/gallery";
import { savedCoverPath } from "@/utils/storageUrl";

const viewer = vi.hoisted(() => ({ uid: "admin" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ getOptionalServerUid: async () => viewer.uid }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { initializeApp } = await import("firebase-admin/app");
  const { Firestore } = await import("firebase-admin/firestore");
  const { getStorage } = await import("firebase-admin/storage");
  const projectId = "demo-ikigaifinder";
  if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw new Error("Storage emulator required");
  const app = initializeApp({ projectId, storageBucket: `${projectId}.appspot.com` }, "render-test");
  return {
    adminDb: new Firestore({ projectId, host: "127.0.0.1:8085", ssl: false }),
    adminBucket: getStorage(app).bucket(),
  };
});

const uid = "renderOwner";
const ctx = { params: Promise.resolve({ uid }) };
const url = `https://example.test/api/admin/users/${uid}/render`;
const doc = adminDb.doc(`ikigaiUsers/${uid}/ikigai/main`);
const entry = adminDb.doc(`_ikigaiGallery/${uid}`);
const prefix = `generated/${uid}/`;
const original = `${prefix}original.png`;
const background = `${prefix}art.png`;
let png: Buffer;

beforeAll(async () => {
  vi.stubEnv("ADMIN_UID", "admin");
  png = await sharp({ create: { width: 1080, height: 1080, channels: 3, background: "#994422" } }).png().toBuffer();
  for (const path of [background, original]) {
    await adminBucket.file(path).save(png, { resumable: false, contentType: "image/png" });
  }
});
beforeEach(async () => {
  viewer.uid = "admin";
  await entry.delete();
  await doc.set({
    ikigaiSharableUrl: true, ikigaiCardName: "  ", ikigaiCardStatement: "Keep this statement.",
    ikigaiCoverImage: original, ikigaiImage: background, updatedAt: "unchanged",
    ikigaiSelected: { ikigai: "A later choice" }, answers: ["private"],
  });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await Promise.all([doc.delete(), entry.delete(), adminBucket.deleteFiles({ prefix })]);
  await adminDb.terminate();
});

async function plan() {
  return (await cardRenderPlan()).find((item) => item.uid === uid)!;
}

async function prepare() {
  return GET(new Request(url, { headers: { "x-card-revision": (await plan()).revision } }), ctx);
}

function save(version: string, bytes = png) {
  return POST(new Request(url, {
    method: "POST", body: new Uint8Array(bytes),
    headers: { "x-card-version": version, "Content-Type": "image/png", "Content-Length": String(bytes.length) },
  }), ctx);
}

it("previews anonymously titled cards and carries only the current gallery approval to a new object", async () => {
  const before = await doc.get();
  const card = savedCard(uid, before)!;
  const [info] = await adminBucket.file(original).getMetadata();
  expect(await reviewCard(uid, versionOf(card, String(info.generation)), true)).toBe(true);
  const featured = (await entry.get()).get("featured");
  expect(await plan()).toEqual({
    uid, name: "", statement: "Keep this statement.", published: true, revision: expect.any(String), savedAt: card.savedAt,
  });
  const response = await prepare();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(Buffer.from(await response.arrayBuffer())).toEqual(png);
  expect((await doc.get()).data()).toEqual(before.data());
  const version = response.headers.get("x-card-version")!;
  expect((await save(version)).status).toBe(204);
  const after = await doc.get();
  expect(after.data()).toEqual({ ...before.data(), ikigaiCoverImage: expect.stringMatching(/^\/api\/media\?object=/) });
  const path = savedCoverPath(uid, after.get("ikigaiCoverImage"))!;
  expect((await adminBucket.file(path).getMetadata())[0].metadata?.previousCover).toBe(original);
  expect((await adminBucket.file(original).exists())[0]).toBe(true);
  expect((await plan()).savedAt).toBe(card.savedAt);
  expect((await galleryPage()).cards).toContainEqual(expect.objectContaining({
    uid, version: featured, image: expect.stringContaining(after.get("ikigaiCoverImage")),
  }));
  expect((await save(version)).status).toBe(409);
});

it("keeps private default cards private and never substitutes an email for the card name", async () => {
  await doc.update({ ikigaiSharableUrl: false, ikigaiImage: "", ikigaiCardName: "private@example.org" });
  expect(await plan()).toMatchObject({ published: false, name: "" });
  const response = await prepare();
  expect(response.status).toBe(204);
  expect((await save(response.headers.get("x-card-version")!)).status).toBe(204);
  expect((await doc.get()).get("ikigaiSharableUrl")).toBe(false);
  expect((await entry.get()).exists).toBe(false);
});

it("does not revive stale approvals or apply a preview after the owner unpublishes", async () => {
  await entry.set({ featured: "old", fingerprint: "different-card", generation: "123" });
  const first = await prepare();
  expect((await save(first.headers.get("x-card-version")!)).status).toBe(204);
  expect((await galleryPage()).cards.some((card) => card.uid === uid)).toBe(false);
  const second = await prepare();
  expect(second.status).toBe(200);
  await doc.update({ ikigaiSharableUrl: false });
  expect((await save(second.headers.get("x-card-version")!)).status).toBe(409);
  expect((await doc.get()).get("ikigaiSharableUrl")).toBe(false);
});

it("rejects non-admin requests, invalid images, stale inputs and another owner’s background", async () => {
  const version = (await prepare()).headers.get("x-card-version")!;
  viewer.uid = uid;
  expect((await prepare()).status).toBe(403);
  expect((await save(version)).status).toBe(403);
  viewer.uid = "admin";
  expect((await save(version, Buffer.from("not a png"))).status).toBe(422);
  await doc.update({ ikigaiCardName: "Updated" });
  expect((await save(version)).status).toBe(409);
  await doc.update({ ikigaiImage: "generated/someoneElse/art.png" });
  expect((await prepare()).status).toBe(409);
  await doc.update({ ikigaiImage: background, ikigaiCoverImage: `${prefix}1600000000000.png` });
  await adminBucket.file(`${prefix}1600000000000.png`).save(png, { resumable: false, contentType: "image/png" });
  expect((await prepare()).status).toBe(409);
});
