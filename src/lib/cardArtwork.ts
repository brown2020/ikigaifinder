import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import sharp from "sharp";
import { adminDb } from "@/firebase/firebaseAdmin";
import { imageInfo } from "@/lib/gallery";
import { readStoredObject } from "@/lib/mediaRead";
import { savedCoverPath } from "@/utils/storageUrl";

const history = (uid: string) => adminDb.collection(`ikigaiProfiles/${uid}/covers`);

async function thumbnail(path: string, generation: string) {
  const media = await readStoredObject(path, undefined, generation);
  if (!media.ok) return null;
  return sharp(media.body.bytes, { limitInputPixels: 16_000_000 })
    .resize(48, 48).removeAlpha().toColourspace("srgb").raw().toBuffer();
}

// Compare the exposed artwork above and below the legacy text panel, avoiding rounded corners.
function matchesArtwork(original: Buffer, candidate: Buffer) {
  let difference = 0;
  let samples = 0;
  for (let y = 3; y < 45; y++) {
    if (y >= 10 && y < 38) continue;
    for (let x = 3 * 3; x < 45 * 3; x++) {
      const i = y * 48 * 3 + x;
      difference += Math.abs(original[i] - candidate[i]);
      samples++;
    }
  }
  return difference / samples < 15;
}

type Card = { uid: string; path: string; savedAt: number };

export async function historicalPath(card: Card, id: string) {
  const snapshot = await history(card.uid).doc(id).get();
  const timestamp = snapshot.get("timestamp");
  if (!(timestamp instanceof Timestamp) || timestamp.toMillis() > card.savedAt) return null;
  return savedCoverPath(card.uid, snapshot.get("downloadUrl"));
}

export async function findHistoricalArt(card: Card, generation: string) {
  const original = await thumbnail(card.path, generation);
  if (!original) return null;
  const candidates = await history(card.uid).where("timestamp", "<=", Timestamp.fromMillis(card.savedAt))
    .orderBy("timestamp", "desc").limit(12).select("downloadUrl").get();
  for (const item of candidates.docs) {
    const path = savedCoverPath(card.uid, item.get("downloadUrl"));
    if (!path || path === card.path || !/^[\w-]{1,128}$/.test(item.id)) continue;
    const art = await imageInfo(path);
    if (!art || !(art.created <= card.savedAt)) continue;
    const pixels = await thumbnail(path, art.generation).catch(() => null);
    if (pixels && matchesArtwork(original, pixels)) return { id: item.id, path, art };
  }
  return null;
}
