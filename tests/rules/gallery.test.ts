import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { adminDb } from "@/firebase/firebaseAdmin";
import { curateCard } from "@/lib/galleryActions";
import { adminGalleryPage, galleryPage } from "@/lib/gallery";
import { saveJourney } from "@/lib/saveJourney";
import { cardFileName } from "@/utils/cardFile";
import { mediaUrlForPath } from "@/utils/storageUrl";

const viewer = vi.hoisted(() => ({ uid: "owner", generation: "1234" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth: async () => ({ uid: viewer.uid }) }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { Firestore } = await import("firebase-admin/firestore");
  return {
    adminDb: new Firestore({ projectId: "demo-ikigaifinder", host: "127.0.0.1:8085", ssl: false }),
    adminAuth: {
      getUser: async () => ({ emailVerified: true }),
      getUsers: async () => ({ users: [{ uid: "owner", email: "private@example.org", metadata: {} }] }),
    },
    adminBucket: { file: () => ({ getMetadata: async () => {
      if (!viewer.generation) throw new Error("Storage unavailable");
      return [{ generation: viewer.generation, contentType: "image/png", size: 80 }];
    } }) },
  };
});

const card = adminDb.doc("ikigaiUsers/owner/ikigai/main");
const entry = adminDb.doc("_ikigaiGallery/owner");
const cover = mediaUrlForPath("generated/owner/card.png");
const other = adminDb.doc("ikigaiUsers/other/ikigai/main");
const profile = adminDb.doc("ikigaiUsers/owner/settings/profile");

beforeEach(async () => {
  vi.stubEnv("ADMIN_UID", "reviewer");
  viewer.uid = "owner";
  viewer.generation = "1234";
  await entry.delete();
  await other.delete();
  await profile.set({ profile: { firstName: "Private", lastName: "Name" } });
  await card.set({
    ikigaiSharableUrl: true, ikigaiCoverImage: cover, ikigaiCardStatement: "Teach others.",
    ikigaiCardName: "Ari", answers: ["private"], ikigaiSelected: { ikigai: "A new choice." },
  });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await Promise.all([card.delete(), entry.delete(), other.delete(), profile.delete()]);
  await adminDb.terminate();
});

async function decision() {
  const row = (await adminGalleryPage("published", false, 1)).cards.find((item) => item.uid === "owner")!;
  return { version: row.version, feature: true, uid: "owner" };
}

it("lists existing public pages without submissions and only features the admin's exact selection", async () => {
  expect((await entry.get()).exists).toBe(false);
  const queue = await adminGalleryPage("published", false, 1);
  expect(queue.cards).toContainEqual(expect.objectContaining({
    uid: "owner", name: "Ari", owner: "Private Name", email: "private@example.org", featured: false, published: true,
  }));
  expect(JSON.stringify(queue)).not.toContain("A new choice.");
  const add = await decision();
  expect((await galleryPage()).cards).toEqual([]);
  expect(await curateCard(add)).toBe(false);
  viewer.uid = "reviewer";
  expect(await curateCard(add)).toBe(true);
  expect((await adminGalleryPage("featured", false, 1)).featured).toBe(1);
  expect((await adminGalleryPage("candidates", false, 1)).cards.some((item) => item.uid === "owner")).toBe(false);
  expect((await galleryPage()).cards).toEqual([{
    uid: "owner", name: "Ari", statement: "Teach others.", image: `${cover}&generation=1234`,
    version: expect.any(String),
  }]);
  expect(await curateCard({ ...add, feature: false })).toBe(true);
  expect((await entry.get()).exists).toBe(false);
  expect((await card.get()).get("ikigaiSharableUrl")).toBe(true);
  expect((await galleryPage()).cards).toEqual([]);
});

it("keeps owners and selections visible without allowing decisions when Storage is unavailable", async () => {
  viewer.uid = "reviewer";
  await other.set({ ikigaiSharableUrl: true, ikigaiCoverImage: "generated/other/2024-01-02T00:00:00.000Z.png" });
  expect(await curateCard(await decision())).toBe(true);
  viewer.generation = "";
  const { cards } = await adminGalleryPage("published", false, 1);
  expect(cards).toContainEqual(expect.objectContaining({ uid: "owner", featured: true, version: "", image: "" }));
  expect(cards).toContainEqual(expect.objectContaining({ uid: "other", featured: false, version: "", image: "" }));
  expect(cards.findIndex(({ uid }) => uid === "owner")).toBeLessThan(cards.findIndex(({ uid }) => uid === "other"));
});

it("checks publication, statement, name and image version against live data", async () => {
  viewer.uid = "reviewer";
  const add = await decision();
  viewer.generation = "4321";
  expect(await curateCard(add)).toBe(false);
  viewer.generation = "1234";
  expect(await curateCard(add)).toBe(true);
  viewer.generation = "5678";
  expect((await galleryPage()).cards).toEqual([]);
  expect((await adminGalleryPage("candidates", false, 1)).cards.some((item) => item.uid === "owner")).toBe(true);
  viewer.generation = "1234";
  for (const change of [{ ikigaiCardName: "Other" }, { ikigaiCardStatement: "Changed" }, { ikigaiSharableUrl: false }]) {
    const original = (await card.get()).data()!;
    await card.update(change);
    expect((await galleryPage()).cards).toEqual([]);
    expect(await curateCard(add)).toBe(false);
    await card.set(original);
  }
  viewer.uid = "owner";
  expect(await saveJourney("owner", { ikigaiCardName: "Renamed" })).toBe("saved");
  expect((await entry.get()).exists).toBe(false);
  viewer.uid = "reviewer";
  expect(await curateCard(add)).toBe(false);
  expect(await curateCard(await decision())).toBe(true);
});

it("keeps unpublished cards preview-only and rejects another owner's cover", async () => {
  viewer.uid = "reviewer";
  const add = await decision();
  await card.update({ ikigaiSharableUrl: false });
  expect(await curateCard(add)).toBe(false);
  const privateView = await adminGalleryPage("unpublished", false, 1);
  expect(privateView.cards).toContainEqual(expect.objectContaining({
    uid: "owner", image: "/api/admin/users/owner/cover", published: false, version: "",
  }));
  expect((await adminGalleryPage("published", false, 1)).cards.some((item) => item.uid === "owner")).toBe(false);
  await card.update({ ikigaiSharableUrl: true, ikigaiCoverImage: mediaUrlForPath("generated/other/card.png") });
  expect(await curateCard(add)).toBe(false);
  expect((await adminGalleryPage("all", false, 1)).cards.some((item) => item.uid === "owner")).toBe(false);
  expect((await entry.get()).exists).toBe(false);
});

it("filters before paginating, includes legacy unsubmitted cards and ignores unrelated paths", async () => {
  const refs = Array.from({ length: 25 }, (_, i) => adminDb.doc(`ikigaiUsers/test${i}/ikigai/main`));
  const unrelated = adminDb.doc("other/test0/ikigai/main");
  try {
    await Promise.all(refs.map((ref, i) => ref.set({
      ikigaiCoverImage: `generated/test${i}/${1800000000000 + i}.png`,
      ikigaiCardStatement: `Test ${i}`, ikigaiCardName: "Ari", ikigaiSharableUrl: true,
      ikigaiImage: `generated/test${i}/background.jpg`,
    })));
    await unrelated.set((await refs[0].get()).data()!);
    await other.set({ ikigaiCoverImage: "generated/other/card.png" });
    const first = await adminGalleryPage("published", true, 1);
    expect(first).toMatchObject({ matching: 25, pages: 2, page: 1 });
    expect(first.cards).toHaveLength(24);
    expect(first.cards[0].uid).toBe("test24");
    expect((await adminGalleryPage("candidates", true, 2)).cards.map(({ uid }) => uid)).toEqual(["test0"]);
    expect((await adminGalleryPage("unpublished", false, 1)).cards.some(({ uid }) => uid === "other")).toBe(true);
    const current = cardFileName(1800000000000, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    await refs[0].update({ ikigaiCoverImage: `generated/test0/${current}` });
    expect(await adminGalleryPage("published", true, 2, "current")).toMatchObject({
      page: 1, pages: 1, matching: 1, published: 1, cards: [{ uid: "test0", isCurrent: true }],
    });
    const legacy = await adminGalleryPage("candidates", true, 1, "legacy");
    expect(legacy).toMatchObject({ pages: 1, matching: 24, published: 24 });
    expect(legacy.cards.every((card) => !card.isCurrent)).toBe(true);
    expect((await adminGalleryPage("unpublished", false, 1, "legacy")).cards).toContainEqual(
      expect.objectContaining({ uid: "other", published: false, isCurrent: false }),
    );
  } finally {
    await Promise.all([...refs, unrelated].map((ref) => ref.delete()));
  }
});
