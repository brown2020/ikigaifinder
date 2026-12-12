import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { adminDb } from "@/firebase/firebaseAdmin";
import { curateCard, setGallerySubmission } from "@/lib/galleryActions";
import { galleryPage, ownerGalleryStatus } from "@/lib/gallery";
import { saveJourney } from "@/lib/saveJourney";
import { mediaUrlForPath } from "@/utils/storageUrl";

const viewer = vi.hoisted(() => ({ uid: "owner", generation: "1234" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth: async () => ({ uid: viewer.uid }) }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { Firestore } = await import("firebase-admin/firestore");
  return {
    adminDb: new Firestore({ projectId: "demo-ikigaifinder", host: "127.0.0.1:8085", ssl: false }),
    adminBucket: { file: () => ({ getMetadata: async () => [{ generation: viewer.generation, contentType: "image/png", size: 80 }] }) },
  };
});

const card = adminDb.doc("ikigaiUsers/owner/ikigai/main");
const entry = adminDb.doc("_ikigaiGallery/owner");
const cover = mediaUrlForPath("generated/owner/card.png");

beforeEach(async () => {
  vi.stubEnv("ADMIN_UID", "reviewer");
  viewer.uid = "owner";
  viewer.generation = "1234";
  await entry.delete();
  await card.set({
    ikigaiSharableUrl: true, ikigaiCoverImage: cover, ikigaiCardStatement: "Teach others.",
    ikigaiCardName: "Ari", answers: ["private"], ikigaiSelected: { ikigai: "A new choice." },
  });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await adminDb.terminate();
});

async function submit() {
  viewer.uid = "owner";
  expect(await setGallerySubmission("owner", cover)).toBe("pending");
  const [submitted] = (await galleryPage("pending")).cards;
  return { version: submitted.version, feature: true, uid: "owner" };
}

it("requires owner opt-in and separate admin approval and ignores stale reviews", async () => {
  expect((await galleryPage("submitted")).cards).toEqual([]);
  viewer.uid = "reviewer";
  expect(await setGallerySubmission("owner", cover)).toBeNull();
  const decision = await submit();
  expect((await galleryPage("featured")).cards).toEqual([]);
  expect(await curateCard(decision)).toBe(false);
  viewer.uid = "reviewer";
  expect(await curateCard(decision)).toBe(true);
  expect(await ownerGalleryStatus("owner")).toBe("featured");
  expect((await galleryPage("featured")).cards).toEqual([{
    uid: "owner", name: "Ari", statement: "Teach others.", image: `${cover}&generation=1234`,
    featured: true, version: decision.version,
  }]);
  expect(await curateCard({ ...decision, feature: false })).toBe(true);
  expect(await ownerGalleryStatus("owner")).toBe("pending");
  viewer.uid = "owner";
  expect(await setGallerySubmission("owner", null)).toBe("none");
  expect((await card.get()).get("ikigaiSharableUrl")).toBe(true);
  await submit();
  viewer.uid = "reviewer";
  expect(await curateCard(decision)).toBe(false);
});

it("checks publication, statement, name and image version against live data", async () => {
  const decision = await submit();
  viewer.uid = "reviewer";
  expect(await curateCard(decision)).toBe(true);
  viewer.generation = "5678";
  expect((await galleryPage("featured")).cards).toEqual([]);
  viewer.generation = "1234";
  for (const change of [{ ikigaiCardName: "Other" }, { ikigaiCardStatement: "Changed" }, { ikigaiSharableUrl: false }]) {
    const original = (await card.get()).data()!;
    await card.update(change);
    expect((await galleryPage("featured")).cards).toEqual([]);
    await card.set(original);
  }
  viewer.uid = "owner";
  expect(await saveJourney("owner", { ikigaiCardName: "Renamed" })).toBe("saved");
  expect((await entry.get()).exists).toBe(false);
});

it("does not submit private, mismatched or other people's images", async () => {
  expect(await setGallerySubmission("owner", "stale")).toBe("none");
  await card.update({ ikigaiSharableUrl: false });
  expect(await setGallerySubmission("owner", cover)).toBe("none");
  const other = mediaUrlForPath("generated/other/card.png");
  await card.update({ ikigaiSharableUrl: true, ikigaiCoverImage: other });
  expect(await setGallerySubmission("owner", other)).toBe("none");
  expect((await entry.get()).exists).toBe(false);
});
