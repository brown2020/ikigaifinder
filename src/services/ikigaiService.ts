import { loadFirestore } from "@/firebase/firebaseClient";
import { canonicalStoredImage } from "@/utils/mediaSrc";
import { STEPPER_QUESTIONS_JSON } from "@/constants/questions";
import { IkigaiUpdateError } from "@/lib/errors";
import { saveJourney } from "@/lib/saveJourney";
import type { Ikigai, IkigaiUpdate, QuestionStep, ImagePromptData } from "@/types";

const ikigaiDocPath = (uid: string) => `ikigaiUsers/${uid}/ikigai/main`;

export const defaultIkigai: Ikigai = {
  id: "",
  answers: STEPPER_QUESTIONS_JSON.map((step) => ({
    ...step,
    questions: step.questions.map((q) => ({ ...q, answer: [] })),
  })),
  ikigaiOptions: [],
  ikigaiSelected: null,
  ikigaiShortlist: [],
  ikigaiGuidance: "",
  ikigaiImage: "",
  ikigaiCoverImage: "",
  ikigaiReport: null,
};

/**
 * The question structure (titles, labels, validation) always comes from code;
 * only answers are taken from storage, so copy edits apply to existing users.
 */
export function withStoredAnswers(stored?: QuestionStep[]): QuestionStep[] {
  const answerById = new Map<string, string[]>();
  stored?.forEach((step) =>
    step.questions?.forEach((q) => {
      if (Array.isArray(q.answer)) answerById.set(String(q.id), q.answer);
    })
  );
  return defaultIkigai.answers.map((step) => ({
    ...step,
    questions: step.questions.map((q) => ({
      ...q,
      answer: answerById.get(String(q.id)) ?? [],
    })),
  }));
}

export async function fetchIkigaiData(uid: string): Promise<Ikigai> {
  if (!uid) throw new Error("User ID is required to fetch ikigai data");

  const { db, doc, getDoc } = await loadFirestore();
  const snap = await getDoc(doc(db, ikigaiDocPath(uid)));
  if (!snap.exists()) return { ...defaultIkigai, id: "main" };

  const data = snap.data() as Partial<Ikigai>;
  return {
    ...defaultIkigai,
    ...data,
    id: snap.id,
    ikigaiOptions: data.ikigaiOptions ?? [],
    ikigaiShortlist: data.ikigaiShortlist ?? [],
    ikigaiHistory: data.ikigaiHistory ?? [],
    ikigaiImage: canonicalStoredImage(data.ikigaiImage, process.env.NEXT_PUBLIC_FIREBASE_STORAGEBUCKET),
    ikigaiCoverImage: canonicalStoredImage(data.ikigaiCoverImage, process.env.NEXT_PUBLIC_FIREBASE_STORAGEBUCKET),
    answers: withStoredAnswers(data.answers),
  };
}

/** Return only the fields written so a late save can't replay an old journey snapshot. */
export async function updateIkigaiData(uid: string, changes: IkigaiUpdate): Promise<Partial<Ikigai>> {
  if (!uid) throw new Error("User ID is required to update ikigai data");

  const patch: Partial<Ikigai> = { ...changes };
  // A spread object can carry extra fields managed by separate server writes.
  delete patch.id;
  delete patch.createdAt;
  delete patch.updatedAt;
  delete patch.ikigaiSharableUrl;
  delete patch.ikigaiExperiment;
  if (changes.answers) patch.answers = withStoredAnswers(changes.answers);

  try {
    const result = await saveJourney(uid, patch);
    if (result === "no-session" && patch.answers &&
        Object.keys(patch).every((key) => ["answers", "ikigaiOptions", "ikigaiSelected"].includes(key)) &&
        !patch.ikigaiOptions?.length && !patch.ikigaiSelected) {
      // Public questionnaires can adopt a guest draft before the session cookie is ready.
      const { db, doc, setDoc, Timestamp } = await loadFirestore();
      await setDoc(doc(db, ikigaiDocPath(uid)), { ...patch, updatedAt: Timestamp.now() }, { merge: true });
    } else if (result !== "saved") {
      throw new Error("Journey update rejected");
    }
    return patch;
  } catch (error) {
    throw new IkigaiUpdateError("Failed to update ikigai data", error);
  }
}

export async function saveGeneratedImageHistory(
  uid: string,
  promptData: ImagePromptData,
  prompt: string,
  downloadUrl: string
): Promise<ImagePromptData> {
  if (!uid) throw new Error("User ID is required to save image history");

  const { db, collection, doc, setDoc, Timestamp } = await loadFirestore();
  const docRef = doc(collection(db, "ikigaiProfiles", uid, "covers"));
  const historyData: ImagePromptData = {
    ...promptData,
    downloadUrl,
    prompt,
    id: docRef.id,
    timestamp: Timestamp.now(),
  };
  await setDoc(docRef, historyData);
  return historyData;
}

/** Live list of the user's most recent generated cover images, newest first. */
export function subscribeToCoverHistory(
  uid: string,
  onChange: (urls: string[]) => void,
  max = 12
): () => void {
  let unsubscribe: (() => void) | null = null;
  let cancelled = false;
  loadFirestore()
    .then(({ db, collection, limit, onSnapshot, orderBy, query }) => {
      if (cancelled) return;
      const q = query(collection(db, "ikigaiProfiles", uid, "covers"), orderBy("timestamp", "desc"), limit(max));
      unsubscribe = onSnapshot(
        q,
        (snapshot) =>
          onChange(
            snapshot.docs
              .map((d) => canonicalStoredImage(d.data().downloadUrl as string | undefined, process.env.NEXT_PUBLIC_FIREBASE_STORAGEBUCKET))
              .filter((url) => url.length > 0)
          ),
        () => onChange([])
      );
    })
    .catch(() => onChange([]));
  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}
