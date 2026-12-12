"use server";

import { FieldValue } from "firebase-admin/firestore";
import { ZodError } from "zod";
import { adminDb } from "@/firebase/firebaseAdmin";
import { requireAuth } from "@/lib/auth/session-server";
import { nextStepSaveSchema, reportStepsSchema, savedExperimentSchema, type NextStepSaveInput } from "@/lib/validation";
import type { IkigaiExperiment, NextStepSaveError } from "@/types";
import { nextStep, recordAttempt } from "@/utils/nextStep";

/** A client merge validates the entire legacy document, even unrelated fields like old idea lists. */
export async function saveNextStep(
  expectedUid: string,
  input: NextStepSaveInput
): Promise<IkigaiExperiment | NextStepSaveError> {
  const session = await requireAuth().catch(() => null);
  if (!session || session.uid !== expectedUid) return "session";
  const parsed = nextStepSaveSchema.safeParse(input);
  if (!parsed.success) return "invalid";
  const { statement, revision, attempt } = parsed.data;

  try {
    const ref = adminDb.doc(`ikigaiUsers/${session.uid}/ikigai/main`);
    return await adminDb.runTransaction<IkigaiExperiment | NextStepSaveError>(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.get("ikigaiSelected.ikigai") !== statement) return "changed";

      const saved = snap.get("ikigaiExperiment");
      const report = snap.get("ikigaiReport");
      const experiment = saved?.statement === statement ? savedExperimentSchema.parse(saved) : null;
      const steps = !experiment?.steps.length && report?.statement === statement
        ? reportStepsSchema.parse(report.firstSteps) : [];
      const current = nextStep(statement, steps, experiment);
      if (!current || (current.experiment.revision ?? 0) !== revision) return "changed";
      if (!current.experiment.steps[attempt.stepIndex]) return "invalid";
      if (attempt.feeling && (
        !current.committed || current.stepIndex !== attempt.stepIndex || current.detail.trim() !== attempt.detail
      )) {
        return "changed";
      }

      const updated = recordAttempt(current.experiment, attempt);
      tx.update(ref, { ikigaiExperiment: updated, updatedAt: FieldValue.serverTimestamp() });
      return updated;
    });
  } catch (error) {
    return error instanceof ZodError ? "changed" : "unavailable";
  }
}
