import "server-only";
import { randomUUID } from "node:crypto";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { DEFAULT_COVER } from "@/constants/ikigai";
import { adminBucket, adminDb } from "@/firebase/firebaseAdmin";
import { historicalPath, recoverCardArtwork } from "@/lib/cardArtwork";
import {
  approval, cardFingerprint, fields, imageInfo, matchesApproval, renderInput, savedCard, savedCards, source, versionOf,
} from "@/lib/gallery";
import type { CardArtwork, CardRecovery } from "@/types";
import { cardFileName } from "@/utils/cardFile";
import { mediaUrlForPath, savedCoverPath } from "@/utils/storageUrl";

const renderFields = [...fields, "ikigaiImage"];

/** Freeze the entire run before the first write, independent of curation filters and page order. */
export async function cardRenderPlan() {
  const saved = await savedCards();
  const pending = saved.filter(({ card }) => !card.isCurrent).map(({ card }) => renderInput(card))
    .sort((a, b) => b.savedAt - a.savedAt);
  return { pending, current: saved.length - pending.length };
}

export async function originalCard(uid: string, revision: string) {
  const [doc] = await adminDb.getAll(source(uid), { fieldMask: renderFields });
  const card = savedCard(uid, doc);
  if (card?.isCurrent) return "current" as const;
  if (!card || versionOf(card, "") !== revision) return null;
  return { doc, card };
}

type RenderSource = { artwork?: CardArtwork | "auto"; historyId?: string; preview?: boolean };

async function renderSource(uid: string, doc: DocumentSnapshot, options: RenderSource = {}) {
  const { artwork: request, historyId, preview } = options;
  const card = savedCard(uid, doc);
  if (card?.isCurrent) return "current" as const;
  if (!card) return { error: "Card no longer available. Refresh the list." };
  if (!request && card.needsTranscription) {
    return { error: "No original statement on file. Check the wording in Re-render card." };
  }
  const cover = await imageInfo(card.path);
  if (!cover) return { error: "Original card image is missing or unsupported." };
  const raw = doc.get("ikigaiImage");

  // Bind the preview to the actual source, never to an automatic search repeated at save time.
  const resolved = (artwork?: CardArtwork, background: string | null = null, generation?: string, id?: string) => ({
    card, background, generation, previous: cover.generation, historyId: id,
    version: versionOf(card, JSON.stringify([cover.generation, artwork, id, background, generation])),
  });

  if (request === "forest") return resolved("forest");
  if (request === "restored" && !preview) return resolved("restored");
  if (!preview || (request !== "history" && request !== "restored")) {
    const artwork = request === "auto" ? "saved" : request;
    if (!historyId && (!raw || raw === DEFAULT_COVER)) return resolved(artwork);
    const path = historyId ? await historicalPath(card, historyId) : savedCoverPath(uid, raw);
    const art = path && path !== card.path ? await imageInfo(path) : null;
    if (path && art && art.created <= card.savedAt) return resolved(artwork, path, art.generation, historyId);
    if (request !== "auto") {
      return { error: art ? "Background is newer than the card. Try matching the original artwork."
        : "Background file missing or unsupported. Try matching the artwork." };
    }
  }

  const match = await recoverCardArtwork(card, cover.generation, request === "restored");
  if (match && "restored" in match) return { ...resolved("restored"), restored: match.restored };
  if (match) return resolved("history", match.path, match.art.generation, match.id);
  if (request === "auto") return { ...resolved("forest"), fallback: true };
  return { error: "Couldn’t recover a clean background from this card. Choose the forest or cancel to keep the original." };
}

export async function prepareRender(uid: string, revision: string, artwork?: CardArtwork | "auto") {
  const original = await originalCard(uid, revision);
  if (original === "current") return original;
  if (!original) return { error: "Card changed. Refresh before previewing." };
  return renderSource(uid, original.doc, { artwork, preview: true });
}

export async function replaceRender(uid: string, version: string, png: Buffer, recovery?: CardRecovery) {
  const [doc] = await adminDb.getAll(source(uid), { fieldMask: renderFields });
  const initial = await renderSource(uid, doc, recovery);
  if (initial === "current") return initial;
  if ("error" in initial || initial.version !== version) return false;
  const path = `generated/${uid}/${cardFileName(initial.card.savedAt, randomUUID())}`;
  const file = adminBucket.file(path);
  await file.save(png, {
    resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
    metadata: {
      contentType: "image/png", cacheControl: "private, no-store",
      metadata: { previousCover: initial.card.path },
    },
  });
  const replacement = await imageInfo(path);
  if (!replacement) throw new Error("Could not verify rendered image");
  const saved = await adminDb.runTransaction(async (tx) => {
    const [latest, entry] = await tx.getAll(source(uid), approval(uid), {
      fieldMask: [...renderFields, "featured", "submitted", "generation", "fingerprint"],
    });
    const live = await renderSource(uid, latest, recovery);
    if (live === "current") return live;
    if ("error" in live || live.version !== version) return false;
    const { card } = live;
    tx.update(latest.ref, {
      ikigaiCoverImage: mediaUrlForPath(path),
      ...(recovery && { ikigaiCardStatement: recovery.statement }),
    });
    if (matchesApproval(card, entry.data()) && entry.get("generation") === live.previous) {
      tx.update(entry.ref, {
        fingerprint: cardFingerprint(path, card.name, recovery?.statement ?? card.statement), generation: replacement.generation,
      });
    }
    return true;
  });
  // A thrown commit may actually have succeeded. Only discard a definitely unused upload.
  if (saved !== true) await file.delete({ ifGenerationMatch: replacement.generation }).catch(() => undefined);
  return saved;
}
