import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { DocumentData } from "firebase-admin/firestore";
import { adminBucket, adminDb } from "@/firebase/firebaseAdmin";
import { allowedImageType, MAX_MEDIA_BYTES } from "@/lib/mediaBytes";
import type { GalleryCard, GalleryStatus } from "@/types";
import { displayStatement, shownStatement } from "@/utils/ikigaiList";
import { usablePersonName } from "@/utils/personName";
import { mediaUrlForPath, savedCoverPath } from "@/utils/storageUrl";

const PAGE_SIZE = 24;
const source = (uid: string) => adminDb.doc(`ikigaiUsers/${uid}/ikigai/main`);
const submission = (uid: string) => adminDb.doc(`_ikigaiGallery/${uid}`);
const fields = ["ikigaiSharableUrl", "ikigaiCoverImage", "ikigaiCardStatement", "ikigaiSelected.ikigai", "ikigaiCardName", "ikigaiImage"];

// Only the name chosen for the card is public. Never fall back to account or profile details.
function publicCard(uid: string, data?: DocumentData) {
  if (data?.ikigaiSharableUrl !== true || typeof data.ikigaiCoverImage !== "string") return null;
  const path = savedCoverPath(uid, data.ikigaiCoverImage);
  if (!path) return null;
  const statement = displayStatement(shownStatement(path, data.ikigaiCardStatement, data.ikigaiSelected?.ikigai) ?? "");
  if (!statement || statement.length > 2000) return null;
  const name = typeof data.ikigaiCardName === "string" ? usablePersonName(data.ikigaiCardName) : "";
  const fingerprint = createHash("sha256").update(JSON.stringify([path, name, statement])).digest("hex");
  return { path, name, statement, fingerprint };
}

async function imageGeneration(path: string) {
  try {
    const [metadata] = await adminBucket.file(path).getMetadata();
    if (!allowedImageType(metadata.contentType) || !metadata.generation || Number(metadata.size) > MAX_MEDIA_BYTES) return null;
    return String(metadata.generation);
  } catch (error) {
    if ((error as { code?: number })?.code === 404) return null;
    throw error;
  }
}

async function currentCard(uid: string, data?: DocumentData, entry?: DocumentData): Promise<GalleryCard | null> {
  if (!entry) return null;
  const card = publicCard(uid, data);
  if (!card || card.fingerprint !== entry.fingerprint || !entry.generation) return null;
  if (await imageGeneration(card.path) !== entry.generation) return null;
  return {
    uid, name: card.name, statement: card.statement, version: entry.submitted,
    featured: entry.featured === entry.submitted,
    image: `${mediaUrlForPath(card.path)}&generation=${entry.generation}`,
  };
}

export async function ownerGalleryStatus(uid: string): Promise<GalleryStatus> {
  const [entry, data] = await adminDb.getAll(submission(uid), source(uid), {
    fieldMask: [...fields, "submitted", "featured", "fingerprint", "generation"],
  });
  const card = await currentCard(uid, data.data(), entry.data());
  return card ? (card.featured ? "featured" : "pending") : "none";
}

export async function submitCard(uid: string, expectedImage: string): Promise<GalleryStatus> {
  return adminDb.runTransaction(async (tx) => {
    const [data, entry] = await tx.getAll(source(uid), submission(uid), {
      fieldMask: [...fields, "fingerprint", "generation", "featured"],
    });
    const card = publicCard(uid, data.data());
    if (!card || mediaUrlForPath(card.path) !== expectedImage) return "none";
    const generation = await imageGeneration(card.path);
    if (!generation) return "none";
    if (entry.get("fingerprint") === card.fingerprint && entry.get("generation") === generation) {
      return entry.get("featured") ? "featured" : "pending";
    }
    // A new submission of the same image must not inherit a previous review.
    const submitted = `${Date.now()}-${randomUUID()}`;
    tx.set(entry.ref, { submitted, pending: submitted, fingerprint: card.fingerprint, generation });
    return "pending";
  });
}

export async function reviewCard(uid: string, version: string, feature: boolean) {
  return adminDb.runTransaction(async (tx) => {
    const [entry, data] = await tx.getAll(submission(uid), source(uid), {
      fieldMask: [...fields, "submitted", "featured", "fingerprint", "generation"],
    });
    if (entry.get("submitted") !== version) return false;
    const card = await currentCard(uid, data.data(), entry.data());
    if (!card || card.featured === feature) return false;
    const { fingerprint, generation } = entry.data()!;
    tx.set(entry.ref, { submitted: version, fingerprint, generation, [feature ? "featured" : "pending"]: version });
    return true;
  });
}

// Each view has its own single-field index. Only featured entries have a featured sort key.
export async function galleryPage(view: "submitted" | "pending" | "featured", after?: string, qualified = false) {
  let query = adminDb.collection("_ikigaiGallery").orderBy(view, "desc");
  if (after && /^\d{13}-[0-9a-f-]{36}$/.test(after)) query = query.startAfter(after);
  const { docs } = await query.limit(PAGE_SIZE + 1).get();
  const page = docs.slice(0, PAGE_SIZE);
  if (!page.length) return { cards: [], next: null };
  const sources = await adminDb.getAll(...page.map((doc) => source(doc.id)), { fieldMask: fields });
  const cards = await Promise.all(page.map((doc, i) => {
    const data = sources[i].data();
    if (qualified && (!publicCard(doc.id, data)?.name || !savedCoverPath(doc.id, data?.ikigaiImage))) return null;
    return currentCard(doc.id, data, doc.data());
  }));
  return {
    cards: cards.filter((card) => card !== null),
    next: docs.length > PAGE_SIZE ? String(page[PAGE_SIZE - 1].get(view)) : null,
  };
}
