import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import sharp from "sharp";
import { adminDb } from "@/firebase/firebaseAdmin";
import { imageInfo } from "@/lib/gallery";
import { restorePanelArtwork } from "@/lib/legacyPanel";
import { readStoredObject } from "@/lib/mediaRead";
import { savedCoverPath } from "@/utils/storageUrl";

const history = (uid: string) => adminDb.collection(`ikigaiProfiles/${uid}/covers`);

function thumbnail(bytes: Buffer) {
  return sharp(bytes, { limitInputPixels: 16_000_000 })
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

async function findHistoricalArt(card: Card, bytes: Buffer) {
  const [original, candidates] = await Promise.all([
    thumbnail(bytes),
    history(card.uid).where("timestamp", "<=", Timestamp.fromMillis(card.savedAt))
      .orderBy("timestamp", "desc").limit(36).select("downloadUrl").get(),
  ]);
  const checked = new Set<string>();
  for (const item of candidates.docs) {
    const path = savedCoverPath(card.uid, item.get("downloadUrl"));
    if (!path || path === card.path || checked.has(path) || !/^[\w-]{1,128}$/.test(item.id)) continue;
    checked.add(path);
    const art = await imageInfo(path);
    if (!art || !(art.created <= card.savedAt)) continue;
    const media = await readStoredObject(path, undefined, art.generation);
    if (!media.ok) continue;
    const pixels = await thumbnail(media.body.bytes).catch(() => null);
    if (pixels && matchesArtwork(original, pixels)) return { id: item.id, path, art };
  }
  return null;
}

export async function recoverCardArtwork(card: Card, generation: string, restoreOnly: boolean) {
  const media = await readStoredObject(card.path, undefined, generation);
  if (!media.ok) return null;
  if (!restoreOnly) {
    const match = await findHistoricalArt(card, media.body.bytes);
    if (match) return match;
  }
  const restored = await restorePanelArtwork(media.body.bytes);
  return restored ? { restored } : null;
}
