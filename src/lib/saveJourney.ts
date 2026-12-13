"use server";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/firebase/firebaseAdmin";
import { requireAuth } from "@/lib/auth/session-server";
import { emailVerificationError } from "@/lib/auth/verified-email";
import { journeyPatchSchema } from "@/lib/validation";
import type { IkigaiUpdate } from "@/types";
import { shownStatement } from "@/utils/ikigaiList";

/** Validate the changed fields, not unrelated data left over from older app versions. */
export async function saveJourney(expectedUid: string, changes: IkigaiUpdate) {
  const session = await requireAuth().catch(() => null);
  if (!session) return "no-session";
  if (session.uid !== expectedUid || session.uid.includes("/")) return "rejected";
  const parsed = journeyPatchSchema.safeParse(changes);
  if (!parsed.success) return "rejected";

  const fields = Object.keys(parsed.data);
  if (parsed.data.ikigaiReport && fields.length !== 1) return "rejected";
  const ref = adminDb.doc(`ikigaiUsers/${session.uid}/ikigai/main`);
  const patch = { ...parsed.data, updatedAt: FieldValue.serverTimestamp() };
  const cardEdit = "ikigaiCoverImage" in patch || "ikigaiCardName" in patch || "ikigaiCardStatement" in patch;
  if (cardEdit || patch.ikigaiReport || patch.ikigaiSelected) {
    const saved = await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const selected = snapshot.get("ikigaiSelected.ikigai");
      if (patch.ikigaiReport && selected !== patch.ikigaiReport.statement) return false;

      // Check publication in the same transaction as the write, including legacy
      // cards that show the current choice and maps sourced from matching reports.
      if (snapshot.get("ikigaiSharableUrl") === true) {
        const cover = snapshot.get("ikigaiCoverImage");
        const statement = snapshot.get("ikigaiCardStatement");
        const current = shownStatement(cover, statement, selected);
        const changesChoice = patch.ikigaiSelected && shownStatement(cover, statement, patch.ikigaiSelected.ikigai) !== current;
        const publishesMap = patch.ikigaiReport?.statement === current;
        if ((cardEdit || changesChoice || publishesMap) && await emailVerificationError(session.uid)) return false;
      }

      if (patch.answers && !cardEdit) tx.set(ref, patch, { mergeFields: Object.keys(patch) });
      else tx.update(ref, patch);
      if (cardEdit) tx.delete(adminDb.doc(`_ikigaiGallery/${session.uid}`));
      return true;
    });
    if (!saved) return "rejected";
  } else if (patch.answers) {
    // Only the questionnaire can start a new journey.
    await ref.set(patch, { mergeFields: Object.keys(patch) });
  } else {
    await ref.update(patch);
  }
  return "saved";
}
