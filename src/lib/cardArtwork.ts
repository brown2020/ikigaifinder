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

// Older cards used a centered panel. Later ones shaded the entire image; compare
// against that layout's gradient too, excluding its title, statement and footer.
function matchesArtwork(original: Buffer, candidate: Buffer) {
  let difference = 0;
  let shadedDifference = 0;
  let samples = 0;
  const tint = [20, 16, 14];
  for (let y = 1; y < 47; y++) {
    if ((y >= 3 && y <= 5) || (y >= 11 && y < 37) || (y >= 42 && y <= 45)) continue;
    const position = (y + 0.5) / 48;
    const opacity = position < 0.45
      ? 0.15 + 0.2 * position / 0.45
      : 0.35 + 0.43 * (position - 0.45) / 0.55;
    for (let i = (y * 48 + 3) * 3; i < (y * 48 + 45) * 3; i++) {
      difference += Math.abs(original[i] - candidate[i]);
      const shaded = candidate[i] * (1 - opacity) + tint[i % 3] * opacity;
      shadedDifference += Math.abs(original[i] - shaded);
      samples++;
    }
  }
  return Math.min(difference, shadedDifference) / samples < 15;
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
