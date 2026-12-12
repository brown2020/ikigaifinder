import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/users/[uid]/render/route";
import { POST as recognize } from "@/app/api/admin/users/[uid]/render/ocr/route";
import { adminBucket, adminDb } from "@/firebase/firebaseAdmin";
import { cardRenderPlan } from "@/lib/cardRenders";
import { adminGalleryPage, galleryPage, reviewCard, savedCard, versionOf } from "@/lib/gallery";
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
    adminAuth: { getUsers: async () => ({ users: [] }) },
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
  return (await cardRenderPlan()).pending.find((item) => item.uid === uid)!;
}

async function prepare(artwork?: string) {
  return GET(new Request(url, {
    headers: { "x-card-revision": (await plan()).revision, ...(artwork && { "x-card-background": artwork }) },
  }), ctx);
}

function recover(response: Response, artwork: string, statement = "Original wording.") {
  const form = new FormData();
  form.set("image", new Blob([new Uint8Array(png)], { type: "image/png" }));
  form.set("statement", statement);
  form.set("artwork", artwork);
  const id = response.headers.get("x-card-history");
  if (id) form.set("historyId", id);
  return POST(new Request(url, {
    method: "POST", body: form, headers: { "x-card-version": response.headers.get("x-card-version")! },
  }), ctx);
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
    uid, name: "", statement: "Keep this statement.", published: true, revision: expect.any(String), savedAt: card.savedAt, isCurrent: false,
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
  expect(savedCard(uid, after)).toMatchObject({ savedAt: card.savedAt, isCurrent: true });
  expect(await plan()).toBeUndefined();
  expect((await galleryPage()).cards).toContainEqual(expect.objectContaining({
    uid, version: featured, image: expect.stringContaining(after.get("ikigaiCoverImage")),
  }));
  const repeat = await save(version);
  expect(repeat.status).toBe(409);
  expect(repeat.headers.get("x-card-current")).toBe("1");
  expect((await doc.get()).updateTime).toEqual(after.updateTime);
});

it("commits one replacement when two admin tabs save the same preview", async () => {
  const version = (await prepare()).headers.get("x-card-version")!;
  const [before] = await adminBucket.getFiles({ prefix });
  const results = await Promise.all([save(version), save(version)]);
  expect(results.map((result) => result.status).sort()).toEqual([204, 409]);
  expect(results.find((result) => result.status === 409)?.headers.get("x-card-current")).toBe("1");
  const [after] = await adminBucket.getFiles({ prefix });
  expect(after).toHaveLength(before.length + 1);
  expect(await plan()).toBeUndefined();
});

it("recognizes cards updated by the original renderer across reloads and unrelated edits", async () => {
  const previous = await plan();
  await doc.update({ ikigaiCoverImage: `${prefix}1738195200000-c598edb1-46bd-4514-abe2-a70f062f4bd8.png` });
  await doc.update({ answers: ["changed"] });
  expect(await plan()).toBeUndefined();
  expect((await cardRenderPlan()).current).toBeGreaterThan(0);
  const response = await GET(new Request(url, { headers: { "x-card-revision": previous.revision } }), ctx);
  expect(response.headers.get("x-card-current")).toBe("1");
  await doc.update({ ikigaiCoverImage: original });
  expect(await plan()).toMatchObject({ uid, isCurrent: false });
});

it("keeps private default cards private and never substitutes an email for the card name", async () => {
  await doc.update({ ikigaiSharableUrl: false, ikigaiImage: "", ikigaiCardName: "private@example.org" });
  expect(await plan()).toMatchObject({ published: false, name: "" });
  const row = (await adminGalleryPage("unpublished", false, 1)).cards.find((item) => item.uid === uid)!;
  expect(row).toMatchObject(await plan());
  const response = await prepare();
  expect(response.status).toBe(204);
  expect((await save(response.headers.get("x-card-version")!)).status).toBe(204);
  expect((await doc.get()).get("ikigaiSharableUrl")).toBe(false);
  expect((await entry.get()).exists).toBe(false);
  expect((await adminGalleryPage("unpublished", false, 1)).cards).toContainEqual(
    expect.objectContaining({ uid, isCurrent: true, published: false }),
  );
});

it("does not revive stale approvals or apply a preview after the owner unpublishes", async () => {
  await entry.set({ featured: "old", fingerprint: "different-card", generation: "123" });
  const first = await prepare();
  expect((await save(first.headers.get("x-card-version")!)).status).toBe(204);
  expect((await galleryPage()).cards.some((card) => card.uid === uid)).toBe(false);
  await doc.update({ ikigaiCoverImage: original });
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

it("allows a reviewed private recovery without touching the draft, name, date or publication", async () => {
  await doc.update({
    ikigaiCardStatement: "", ikigaiSelected: null, ikigaiImage: "unavailable", ikigaiSharableUrl: false,
  });
  const before = await doc.get();
  const card = await plan();
  expect((await prepare()).status).toBe(409);
  expect((await prepare("saved")).status).toBe(409);
  const preview = await prepare("forest");
  expect(preview.status).toBe(204);
  expect((await recover(preview, "saved")).status).toBe(409);
  expect((await recover(preview, "forest", " ** ")).status).toBe(400);
  expect((await recover(preview, "forest", "a".repeat(2001))).status).toBe(400);
  viewer.uid = "not-admin";
  expect((await recover(preview, "forest")).status).toBe(403);
  viewer.uid = "admin";
  expect((await doc.get()).updateTime).toEqual(before.updateTime);
  expect((await recover(preview, "forest")).status).toBe(204);
  const after = await doc.get();
  expect(after.data()).toEqual({
    ...before.data(), ikigaiCardStatement: "Original wording.", ikigaiCoverImage: expect.stringContaining("/api/media"),
  });
  expect(savedCard(uid, after)).toMatchObject({ isCurrent: true, savedAt: card.savedAt, name: "", published: false });
  expect((await entry.get()).exists).toBe(false);
});

it("requires individual review for a later choice, then preserves an exact gallery approval", async () => {
  await doc.update({ ikigaiCardStatement: "" });
  const card = savedCard(uid, await doc.get())!;
  const [info] = await adminBucket.file(original).getMetadata();
  expect(await reviewCard(uid, versionOf(card, String(info.generation)), true)).toBe(true);
  const featured = (await entry.get()).get("featured");
  const skipped = await prepare();
  expect(skipped.status).toBe(409);
  expect((await skipped.json()).error).toContain("original statement");
  const preview = await prepare("saved");
  expect((await recover(preview, "saved")).status).toBe(204);
  expect((await doc.get()).get("ikigaiSelected.ikigai")).toBe("A later choice");
  expect((await galleryPage()).cards).toContainEqual(expect.objectContaining({
    uid, version: featured, statement: "Original wording.",
  }));
});

it("matches only older artwork belonging to this card and rejects a changed match", async () => {
  const covers = adminDb.collection(`ikigaiProfiles/${uid}/covers`);
  const other = `${prefix}different.png`;
  const different = await sharp(png).negate().png().toBuffer();
  await adminBucket.file(other).save(different, { resumable: false, contentType: "image/png" });
  const timestamp = new Date(Date.now() - 10000);
  try {
    await covers.doc("foreign").set({ downloadUrl: "generated/someoneElse/art.png", timestamp });
    await covers.doc("newer").set({ downloadUrl: background, timestamp: new Date(Date.now() + 60000) });
    await covers.doc("different").set({ downloadUrl: other, timestamp });
    await doc.update({ ikigaiImage: "unavailable" });
    expect((await prepare("history")).status).toBe(409);
    await covers.doc("originalArt").set({ downloadUrl: background, timestamp });
    const preview = await prepare("history");
    expect(preview.status).toBe(200);
    expect(preview.headers.get("x-card-history")).toBe("originalArt");
    expect(Buffer.from(await preview.arrayBuffer())).toEqual(png);
    await covers.doc("originalArt").update({ downloadUrl: other });
    expect((await recover(preview, "history")).status).toBe(409);
    await covers.doc("originalArt").update({ downloadUrl: background });
    expect((await recover(await prepare("history"), "history")).status).toBe(204);
    expect((await doc.get()).get("ikigaiImage")).toBe("unavailable");
  } finally {
    await adminDb.recursiveDelete(covers);
  }
});

it("restricts OCR to the admin and the requested revision without writing the result", async () => {
  const revision = (await plan()).revision;
  const request = () => recognize(new Request(`${url}/ocr`, {
    method: "POST", headers: { "x-card-revision": revision },
  }), ctx);
  viewer.uid = uid;
  expect((await request()).status).toBe(403);
  viewer.uid = "admin";
  const response = await request();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ statement: "" });
  expect((await plan()).revision).toBe(revision);
  await doc.update({ ikigaiCardName: "Changed" });
  expect((await request()).status).toBe(409);
});

it.each([
  { layout: "panel", published: true, statement: "" },
  { layout: "gradient", published: false, statement: "Keep this statement." },
])("recovers $layout artwork automatically when the selected background is newer", async ({ layout, published, statement }) => {
  const history = adminDb.doc(`ikigaiProfiles/${uid}/covers/${layout}`);
  const savedAt = Date.now();
  const path = `${prefix}${layout === "panel" ? new Date(savedAt).toISOString() : savedAt}.png`;
  const newer = `${prefix}draft-${layout}.png`;
  const overlay = layout === "panel"
    ? '<rect x="110" y="340" width="860" height="400" fill="black" opacity=".5"/>'
    : `<defs><linearGradient id="shade" x2="0" y2="1">
        <stop offset="0" stop-color="#14100e" stop-opacity=".15"/>
        <stop offset=".45" stop-color="#14100e" stop-opacity=".35"/>
        <stop offset="1" stop-color="#14100e" stop-opacity=".78"/>
      </linearGradient></defs><rect width="1080" height="1080" fill="url(#shade)"/>`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080">${overlay}</svg>`);
  const cardPng = await sharp(png).composite([{ input: svg }]).png().toBuffer();
  await adminBucket.file(path).save(cardPng, { resumable: false, contentType: "image/png" });
  await adminBucket.file(newer).save(await sharp(png).negate().png().toBuffer(), { resumable: false, contentType: "image/png" });
  await doc.update({ ikigaiImage: newer, ikigaiCoverImage: path, ikigaiCardStatement: statement, ikigaiSharableUrl: published });
  await history.set({ timestamp: new Date(savedAt - 1), downloadUrl: background });
  try {
    expect(Boolean((await plan()).needsTranscription)).toBe(!statement);
    expect((await prepare()).status).toBe(409);
    const preview = await prepare("auto");
    expect(preview.status).toBe(200);
    expect(preview.headers.get("x-card-history")).toBe(layout);
    expect(Buffer.from(await preview.arrayBuffer())).toEqual(png);
    expect((await doc.get()).get("ikigaiCoverImage")).toBe(path);
    expect((await recover(preview, "history", statement || "Recovered wording.")).status).toBe(204);
    expect((await doc.get()).data()).toMatchObject({
      ikigaiImage: newer, ikigaiSharableUrl: published, ikigaiCardStatement: statement || "Recovered wording.",
      ikigaiSelected: { ikigai: "A later choice" },
    });
  } finally {
    await history.delete();
  }
});

it("marks the forest as a replacement when no safe match exists and never switches sources at save", async () => {
  await doc.update({ ikigaiImage: "unavailable" });
  const preview = await prepare("auto");
  expect(preview.status).toBe(204);
  expect(preview.headers.get("x-card-fallback")).toBe("forest");
  expect((await recover(preview, "auto")).status).toBe(400);
  expect((await recover(preview, "saved")).status).toBe(409);
  expect((await recover(preview, "forest")).status).toBe(204);
});

it("recovers a missing legacy background from the card, bound to the previewed generation", async () => {
  const path = `${prefix}2024-12-29T18:00:00.000Z.png`;
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080">
    <rect x="106" y="360" width="868" height="360" rx="12" fill="black" opacity=".5"/>
    <path d="M140 420h180 M140 515h710 M140 560h640 M810 665h120" stroke="white" stroke-width="12"/>
  </svg>`);
  const composite = await sharp(png).composite([{ input: overlay }]).png().toBuffer();
  const upload = () => adminBucket.file(path).save(composite, { resumable: false, contentType: "image/png" });
  await upload();
  await doc.update({ ikigaiCoverImage: path, ikigaiCardStatement: "" });
  const before = await doc.get();
  expect((await prepare()).status).toBe(409);
  for (const mode of ["auto", "history", "restored"]) {
    const preview = await prepare(mode);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("x-card-fallback")).toBe("restored");
    expect(preview.headers.get("cache-control")).toBe("private, no-store");
    const { data, info } = await sharp(Buffer.from(await preview.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
    const rgb = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3));
    expect(rgb(20, 20)).toEqual([153, 68, 34]);
    for (const y of [420, 460, 515, 560]) {
      const pixel = rgb(220, y);
      expect(pixel.every((channel, i) => Math.abs(channel - [153, 68, 34][i]) < 3)).toBe(true);
    }
  }
  const preview = await prepare("history");
  expect((await recover(preview, "forest")).status).toBe(409);
  expect((await doc.get()).updateTime).toEqual(before.updateTime);
  await upload();
  expect((await recover(preview, "restored")).status).toBe(409);
  expect((await recover(await prepare("restored"), "restored")).status).toBe(204);
  expect((await doc.get()).data()).toMatchObject({
    ikigaiSharableUrl: true, ikigaiImage: background, ikigaiCardStatement: "Original wording.",
    ikigaiSelected: { ikigai: "A later choice" },
  });
  expect((await adminBucket.file(path).exists())[0]).toBe(true);
});
