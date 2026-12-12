import "server-only";
import { randomUUID } from "node:crypto";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { DEFAULT_COVER } from "@/constants/ikigai";
import { adminBucket, adminDb } from "@/firebase/firebaseAdmin";
import {
  approval, cardFingerprint, fields, imageInfo, matchesApproval, renderInput, savedCard, savedCards, source, versionOf,
} from "@/lib/gallery";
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

async function renderSource(uid: string, doc: DocumentSnapshot) {
  const card = savedCard(uid, doc);
  if (card?.isCurrent) return "current" as const;
  if (!card?.statement) return null;
  const raw = doc.get("ikigaiImage");
  const background = savedCoverPath(uid, raw);
  if ((raw && raw !== DEFAULT_COVER && !background) || background === card.path) return null;
  const [cover, art] = await Promise.all([imageInfo(card.path), background ? imageInfo(background) : null]);
  // The designer may have saved a newer draft background without saving a new card.
  if (!cover || (background && (!art || art.created > card.savedAt))) return null;
  return {
    card, background, generation: art?.generation, previous: cover.generation,
    version: versionOf(card, `${cover.generation}:${art?.generation ?? "default"}`),
  };
}

export async function prepareRender(uid: string, revision: string) {
  const [doc] = await adminDb.getAll(source(uid), { fieldMask: renderFields });
  const input = await renderSource(uid, doc);
  if (input === "current") return input;
  return input && versionOf(input.card, "") === revision ? input : null;
}

export async function replaceRender(uid: string, version: string, png: Buffer) {
  const [doc] = await adminDb.getAll(source(uid), { fieldMask: renderFields });
  const initial = await renderSource(uid, doc);
  if (initial === "current") return initial;
  if (!initial || initial.version !== version) return false;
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
    const live = await renderSource(uid, latest);
    if (live === "current") return live;
    if (!live || live.version !== version) return false;
    const { card } = live;
    tx.update(latest.ref, { ikigaiCoverImage: mediaUrlForPath(path) });
    if (matchesApproval(card, entry.data()) && entry.get("generation") === live.previous) {
      tx.update(entry.ref, {
        fingerprint: cardFingerprint(path, card.name, card.statement), generation: replacement.generation,
      });
    }
    return true;
  });
  // A thrown commit may actually have succeeded. Only discard a definitely unused upload.
  if (saved !== true) await file.delete({ ifGenerationMatch: replacement.generation }).catch(() => undefined);
  return saved;
}
