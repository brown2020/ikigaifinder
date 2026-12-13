import { create } from "zustand";
import { useAuthStore } from "./useAuthStore";
import { withDevtools } from "./middleware";
import {
  defaultIkigai,
  fetchIkigaiData,
  updateIkigaiData,
  withStoredAnswers,
} from "@/services/ikigaiService";
import { clearGuestAnswers, countAnswered, loadGuestAnswers, saveGuestAnswers } from "@/utils/guestDraft";
import { mergeAnswerEdits } from "@/utils/answers";
import { saveNextStep } from "@/lib/saveNextStep";
import type { NextStepSaveInput } from "@/lib/validation";
import type { Ikigai, IkigaiUpdate, NextStepSaveError, QuestionStep } from "@/types";

type LoadStatus = "idle" | "loading" | "ready" | "error";

interface IkigaiStore {
  ikigaiData: Ikigai;
  /** Tracks the initial hydration (Firestore, or this device for guests), not individual saves. */
  status: LoadStatus;
  pendingSaves: number;
  error: Error | null;
  fetchIkigai: () => Promise<void>;
  /** Hydrates a signed-out visitor's answers from this device. */
  loadGuest: () => void;
  /**
   * Persists a partial update. Resolves to false if it failed or the user changed mid-flight.
   * `quiet` saves (autosave) don't count toward pendingSaves, so buttons don't flash a spinner while typing.
   * `base` is the answers the form last saw; when given, only the questions it changed are applied
   * onto the latest saved answers, so another tab's edits to other questions survive.
   */
  updateIkigai: (data: IkigaiUpdate, options?: { quiet?: boolean; base?: QuestionStep[] }) => Promise<boolean>;
  saveStep: (input: NextStepSaveInput) => Promise<NextStepSaveError | null>;
  recordPublication: (uid: string, published: boolean) => void;
  resetIkigai: () => void;
}

const isCurrentUser = (uid: string) => uid === useAuthStore.getState().uid;
const toError = (err: unknown, fallback: string) =>
  err instanceof Error ? err : new Error(fallback);

/**
 * Carries answers written before sign-up into the account. Guest answers win
 * only when they go further than what the account already has, so a stray
 * signed-out visit can't overwrite a returning user's work.
 */
async function adoptGuestAnswers(uid: string, data: Ikigai): Promise<Ikigai> {
  const draft = loadGuestAnswers();
  if (!draft) return data;
  const answers = withStoredAnswers(draft);
  if (countAnswered(answers) <= countAnswered(data.answers)) {
    clearGuestAnswers();
    return data;
  }
  const patch = await updateIkigaiData(uid, { answers, ikigaiOptions: [] });
  if (isCurrentUser(uid)) clearGuestAnswers();
  return { ...data, ...patch };
}

export const useIkigaiStore = create<IkigaiStore>()(
  withDevtools("ikigai-store", (set, get) => ({
    ikigaiData: defaultIkigai,
    status: "idle",
    pendingSaves: 0,
    error: null,

    fetchIkigai: async () => {
      const uid = useAuthStore.getState().uid;
      if (!uid) return;
      set({ status: "loading", error: null }, false, "ikigai/fetchStart");
      try {
        const saved = await fetchIkigaiData(uid);
        if (!isCurrentUser(uid)) return;
        const data = await adoptGuestAnswers(uid, saved);
        if (!isCurrentUser(uid)) return;
        set({ ikigaiData: data, status: "ready" }, false, "ikigai/fetchSuccess");
      } catch (err) {
        if (!isCurrentUser(uid)) return;
        set({ error: toError(err, "Failed to load your ikigai"), status: "error" }, false, "ikigai/fetchError");
      }
    },

    loadGuest: () => {
      const answers = withStoredAnswers(loadGuestAnswers() ?? undefined);
      set({ ikigaiData: { ...defaultIkigai, answers }, status: "ready", error: null }, false, "ikigai/loadGuest");
    },

    saveStep: async (input) => {
      const uid = useAuthStore.getState().uid;
      if (!uid) return "session";
      set((s) => ({ pendingSaves: s.pendingSaves + 1 }), false, "ikigai/stepStart");
      try {
        const result = await saveNextStep(uid, input);
        if (!isCurrentUser(uid)) return "session";
        if (typeof result === "string") return result;
        if (get().ikigaiData.ikigaiSelected?.ikigai !== input.statement) return "changed";
        set((s) => ({ ikigaiData: { ...s.ikigaiData, ikigaiExperiment: result } }), false, "ikigai/stepSaved");
        return null;
      } catch {
        return "unavailable";
      } finally {
        if (isCurrentUser(uid)) {
          set((s) => ({ pendingSaves: Math.max(0, s.pendingSaves - 1) }), false, "ikigai/stepEnd");
        }
      }
    },

    updateIkigai: async (updateData, options) => {
      const quiet = Boolean(options?.quiet);
      const uid = useAuthStore.getState().uid;
      if (!uid) {
        // Guests can only answer questions; everything else needs an account.
        if (!updateData.answers) return false;
        const edited = withStoredAnswers(updateData.answers);
        const answers = options?.base
          ? mergeAnswerEdits(options.base, edited, withStoredAnswers(loadGuestAnswers() ?? undefined))
          : edited;
        saveGuestAnswers(answers);
        set((s) => ({ ikigaiData: { ...s.ikigaiData, answers } }), false, "ikigai/updateGuest");
        return true;
      }
      if (!quiet) {
        set((s) => ({ pendingSaves: s.pendingSaves + 1, error: null }), false, "ikigai/updateStart");
      }
      try {
        let data = updateData;
        if (updateData.answers && options?.base) {
          const latest = await fetchIkigaiData(uid);
          if (!isCurrentUser(uid)) return false;
          data = { ...updateData, answers: mergeAnswerEdits(options.base, withStoredAnswers(updateData.answers), latest.answers) };
        }
        const patch = await updateIkigaiData(uid, data);
        if (!isCurrentUser(uid)) return false;
        set((s) => ({ ikigaiData: { ...s.ikigaiData, ...patch } }), false, "ikigai/updateSuccess");
        return true;
      } catch (err) {
        if (!isCurrentUser(uid)) return false;
        const error = toError(err, "Failed to save your ikigai");
        set({ error }, false, "ikigai/updateError");
        return false;
      } finally {
        if (!quiet && isCurrentUser(uid)) {
          set((s) => ({ pendingSaves: Math.max(0, s.pendingSaves - 1) }), false, "ikigai/updateEnd");
        }
      }
    },

    recordPublication: (uid, published) => {
      if (!uid || !isCurrentUser(uid)) return;
      set((s) => ({ ikigaiData: { ...s.ikigaiData, ikigaiSharableUrl: published } }), false, "ikigai/publication");
    },

    resetIkigai: () =>
      set({ ikigaiData: defaultIkigai, status: "idle", pendingSaves: 0, error: null }, false, "ikigai/reset"),
  }))
);

export const selectIsSaving = (state: IkigaiStore): boolean => state.pendingSaves > 0;
