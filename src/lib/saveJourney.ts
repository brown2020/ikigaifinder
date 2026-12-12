"use server";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/firebase/firebaseAdmin";
import { requireAuth } from "@/lib/auth/session-server";
import { journeyPatchSchema } from "@/lib/validation";
import type { IkigaiUpdate } from "@/types";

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
  if (patch.ikigaiReport) {
    const statement = patch.ikigaiReport.statement;
    const saved = await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (snapshot.get("ikigaiSelected.ikigai") !== statement) return false;
      tx.update(ref, patch);
      return true;
    });
    if (!saved) return "rejected";
  } else if ("ikigaiCoverImage" in patch || "ikigaiCardName" in patch || "ikigaiCardStatement" in patch) {
    const batch = adminDb.batch();
    batch.update(ref, patch);
    batch.delete(adminDb.doc(`_ikigaiGallery/${session.uid}`));
    await batch.commit();
  } else if (patch.answers) {
    // Only the questionnaire can start a new journey.
    await ref.set(patch, { mergeFields: Object.keys(patch) });
  } else {
    await ref.update(patch);
  }
  return "saved";
}
