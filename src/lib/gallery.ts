import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { adminBucket, adminDb } from "@/firebase/firebaseAdmin";
import { galleryOwners } from "@/lib/adminDirectory";
import { allowedImageType, MAX_MEDIA_BYTES } from "@/lib/mediaBytes";
import type { AdminGalleryCard, CardFormat, CardRenderInput, GalleryCard, GalleryFilter } from "@/types";
import { cardFileInfo } from "@/utils/cardFile";
import { displayStatement, shownStatement } from "@/utils/ikigaiList";
import { usablePersonName } from "@/utils/personName";
import { mediaUrlForPath, savedCoverPath } from "@/utils/storageUrl";

const PAGE_SIZE = 24;
export const source = (uid: string) => adminDb.doc(`ikigaiUsers/${uid}/ikigai/main`);
export const approval = (uid: string) => adminDb.doc(`_ikigaiGallery/${uid}`);
export const fields = ["ikigaiSharableUrl", "ikigaiCoverImage", "ikigaiCardStatement", "ikigaiSelected.ikigai", "ikigaiCardName"];
const hash = (values: unknown[]) => createHash("sha256").update(JSON.stringify(values)).digest("hex");
export const cardFingerprint = (path: string, name: string, statement: string) => hash([path, name, statement]);

// Only the name chosen for the card is public. Never fall back to account or profile details.
export function savedCard(uid: string, snapshot: DocumentSnapshot) {
  const data = snapshot.data();
  const path = savedCoverPath(uid, data?.ikigaiCoverImage);
  if (!data || !path) return null;
  const text = displayStatement(shownStatement(path, data.ikigaiCardStatement, data.ikigaiSelected?.ikigai) ?? "");
  const statement = text.length <= 2000 ? text : "";
  const name = typeof data.ikigaiCardName === "string" ? usablePersonName(data.ikigaiCardName) : "";
  const fingerprint = cardFingerprint(path, name, statement);
  const file = cardFileInfo(path, Math.floor(snapshot.updateTime?.toMillis() ?? 0));
  return {
    uid, path, name, statement, fingerprint, ...file, published: data.ikigaiSharableUrl === true,
    updated: snapshot.updateTime, needsTranscription: typeof data.ikigaiCardStatement !== "string" || !data.ikigaiCardStatement || !statement,
  };
}

type SavedCard = NonNullable<ReturnType<typeof savedCard>>;
type InventoryRow = { card: SavedCard; issues: string[]; featured: boolean; generation?: string | null };

export async function imageInfo(path: string) {
  try {
    const [metadata] = await adminBucket.file(path).getMetadata();
    if (!allowedImageType(metadata.contentType) || !metadata.generation || Number(metadata.size) > MAX_MEDIA_BYTES) return null;
    return { generation: String(metadata.generation), created: Date.parse(metadata.timeCreated ?? "") };
  } catch (error) {
    if (String((error as { code?: unknown })?.code) === "404") return null;
    throw error;
  }
}

async function imageGeneration(path: string) {
  return (await imageInfo(path))?.generation ?? null;
}

export function matchesApproval(card: SavedCard, entry?: DocumentData) {
  return Boolean(card.published && card.statement && entry?.featured && (!entry.submitted || entry.featured === entry.submitted)
    && entry.fingerprint === card.fingerprint && entry.generation);
}

export function versionOf(card: SavedCard, generation: string) {
  return hash([card.fingerprint, generation, card.updated?.seconds, card.updated?.nanoseconds]);
}

export function renderInput(card: SavedCard): CardRenderInput {
  const { uid, name, statement, savedAt, published, isCurrent } = card;
  return {
    uid, name, statement, savedAt, published, isCurrent, revision: versionOf(card, ""),
    ...(card.needsTranscription && { needsTranscription: true }),
  };
}

const pinnedImage = (path: string, generation: string) => `${mediaUrlForPath(path)}&generation=${generation}`;

async function approvedCard(card: SavedCard | null, entry?: DocumentData): Promise<GalleryCard | null> {
  if (!card || !entry || !matchesApproval(card, entry)) return null;
  if (await imageGeneration(card.path) !== entry.generation) return null;
  return {
    uid: card.uid, name: card.name, statement: card.statement, version: entry.featured,
    image: pinnedImage(card.path, entry.generation),
  };
}

export async function reviewCard(uid: string, version: string, feature: boolean) {
  return adminDb.runTransaction(async (tx) => {
    const [entry, data] = await tx.getAll(approval(uid), source(uid), {
      fieldMask: [...fields, "submitted", "featured", "fingerprint", "generation"],
    });
    const card = savedCard(uid, data);
    if (!card?.published || !card.statement) return false;
    const generation = await imageGeneration(card.path);
    if (!generation || versionOf(card, generation) !== version) return false;
    const featured = matchesApproval(card, entry.data()) && entry.get("generation") === generation;
    if (featured === feature) return false;
    if (feature) {
      tx.set(entry.ref, { featured: `${String(card.savedAt).padStart(13, "0")}-${randomUUID()}`, fingerprint: card.fingerprint, generation });
    } else {
      tx.delete(entry.ref);
    }
    return true;
  });
}

/** Public reads start only from explicit approvals, never from the admin inventory. */
export async function galleryPage(after?: string) {
  let query = adminDb.collection("_ikigaiGallery").orderBy("featured", "desc");
  if (after && /^\d{13}-[0-9a-f-]{36}$/.test(after)) query = query.startAfter(after);
  const { docs } = await query.limit(PAGE_SIZE + 1).get();
  const page = docs.slice(0, PAGE_SIZE);
  if (!page.length) return { cards: [], next: null };
  const sources = await adminDb.getAll(...page.map((doc) => source(doc.id)), { fieldMask: fields });
  const cards = await Promise.all(page.map((doc, i) => approvedCard(savedCard(doc.id, sources[i]), doc.data())));
  return {
    cards: cards.filter((card) => card !== null),
    next: docs.length > PAGE_SIZE ? String(page[PAGE_SIZE - 1].get("featured")) : null,
  };
}

export async function savedCards() {
  const journeys = await adminDb.collectionGroup("ikigai").select(...fields, "ikigaiImage").get();
  return journeys.docs.flatMap((doc) => {
    const uid = /^ikigaiUsers\/([A-Za-z0-9]{1,128})\/ikigai\/main$/.exec(doc.ref.path)?.[1];
    const card = uid && savedCard(uid, doc);
    return card ? [{ card, background: doc.get("ikigaiImage") as unknown }] : [];
  });
}

/** Admin only. The saved journey, including pre-gallery publications, determines eligibility. */
export async function adminGalleryPage(filter: GalleryFilter, qualified: boolean, requestedPage: number, format: CardFormat | "all" = "all") {
  const [saved, approvals] = await Promise.all([
    savedCards(),
    adminDb.collection("_ikigaiGallery").orderBy("featured").get(),
  ]);
  const entries = new Map(approvals.docs.map((doc) => [doc.id, doc.data()]));
  const inventory = saved.flatMap<InventoryRow>(({ card, background }) => {
    if (format !== "all" && card.isCurrent !== (format === "current")) return [];
    const issues: string[] = [];
    if (!card.name) issues.push("No card name");
    if (!card.statement) issues.push("No statement");
    if (!savedCoverPath(card.uid, background)) issues.push("Default background");
    return qualified && issues.length ? [] : [{ card, issues, featured: false }];
  });
  const approved = inventory.filter(({ card }) => matchesApproval(card, entries.get(card.uid)));
  // Verify approved images before filtering, without probing every unfeatured image in Storage.
  let offset = 0;
  async function checkNext(): Promise<void> {
    const row = approved[offset++];
    if (!row) return;
    try {
      row.generation = await imageGeneration(row.card.path);
      row.featured = row.generation === entries.get(row.card.uid)?.generation;
    } catch {
      // Keep the recorded selection visible but don't offer actions on an unverified image.
      row.generation = null;
      row.featured = true;
    }
    return checkNext();
  }
  await Promise.all(Array.from({ length: Math.min(12, approved.length) }, checkNext));
  const published = inventory.filter(({ card }) => card.published).length;
  const featured = inventory.filter((row) => row.featured).length;
  const matching = inventory.filter(({ card, featured }) => {
    switch (filter) {
      case "published": return card.published;
      case "unpublished": return !card.published;
      case "candidates": return card.published && !featured;
      case "featured": return featured;
      case "all": return true;
    }
  }).sort((a, b) => b.card.savedAt - a.card.savedAt || a.card.uid.localeCompare(b.card.uid));
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const page = Math.min(requestedPage, pages);
  const rows = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const [owners, previews] = await Promise.all([
    galleryOwners(rows.map(({ card }) => card.uid)),
    Promise.all(rows.map(async ({ card, generation }) => {
      if (!card.published) return { image: `/api/admin/users/${card.uid}/cover`, version: "" };
      const current = generation === undefined ? await imageGeneration(card.path).catch(() => null) : generation;
      return current
        ? { image: pinnedImage(card.path, current), version: versionOf(card, current) }
        : { image: "", version: "" };
    })),
  ]);
  const cards: AdminGalleryCard[] = rows.map(({ card, issues, featured }, i) => ({
    ...renderInput(card),
    featured, issues, ...owners[i], ...previews[i],
  }));
  return { cards, page, pages, matching: matching.length, total: inventory.length, published, featured };
}
