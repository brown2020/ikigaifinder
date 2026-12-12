import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultIkigai } from "@/services/ikigaiService";
import { useAuthStore } from "./useAuthStore";
import { selectIsSaving, useIkigaiStore } from "./useIkigaiStore";

const { setDoc, getDoc, updatedAt } = vi.hoisted(() => ({
  setDoc: vi.fn(),
  getDoc: vi.fn(),
  updatedAt: { seconds: 123, nanoseconds: 0 },
}));

vi.mock("@/firebase/firebaseClient", () => ({
  loadFirestore: async () => ({
    db: {},
    doc: (_db: unknown, path: string) => path,
    setDoc,
    getDoc,
    Timestamp: { now: () => updatedAt },
  }),
}));

const { updateIkigai, resetIkigai } = useIkigaiStore.getState();
const path = "ikigaiUsers/alex/ikigai/main";

describe("ikigai saves", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ uid: "alex" });
    resetIkigai();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("writes explicit clears without sending unrelated fields or changing sharing", async () => {
    useIkigaiStore.setState({
      ikigaiData: { ...defaultIkigai, ikigaiCoverImage: "cover", ikigaiSharableUrl: true },
    });
    const changes = { id: "stale", ikigaiOptions: [], ikigaiSelected: null, ikigaiSharableUrl: false };
    expect(await updateIkigai(changes)).toBe(true);
    expect(setDoc).toHaveBeenCalledWith(
      path, { ikigaiOptions: [], ikigaiSelected: null, updatedAt }, { merge: true }
    );
    expect(useIkigaiStore.getState().ikigaiData).toMatchObject({
      ikigaiCoverImage: "cover", ikigaiSharableUrl: true,
    });
  });

  it("adopts a guest draft without rewriting the account's other progress", async () => {
    const answers = structuredClone(defaultIkigai.answers);
    answers[0].questions[0].answer = ["Biking"];
    const removeItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => JSON.stringify(answers), removeItem } });
    getDoc.mockResolvedValueOnce({
      id: "main", exists: () => true, data: () => ({ ikigaiGuidance: "Outdoors" }),
    });

    await useIkigaiStore.getState().fetchIkigai();
    expect(setDoc).toHaveBeenCalledWith(path, { answers, ikigaiOptions: [], updatedAt }, { merge: true });
    expect(useIkigaiStore.getState().ikigaiData).toMatchObject({ id: "main", answers, ikigaiGuidance: "Outdoors" });
    expect(removeItem).toHaveBeenCalledOnce();
  });

  it("keeps a newer card when a slow autosave finishes, including another tab's answer", async () => {
    const base = defaultIkigai.answers;
    const edited = structuredClone(base);
    edited[0].questions[0].answer = ["Biking"];
    const remote = structuredClone(base);
    remote[1].questions[0].answer = ["Teaching"];
    const read = Promise.withResolvers<unknown>();
    getDoc.mockReturnValueOnce(read.promise);

    const saving = updateIkigai({ answers: edited }, { base, quiet: true });
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(false);
    expect(await updateIkigai({ ikigaiCoverImage: "new card" })).toBe(true);
    read.resolve({ exists: () => true, data: () => ({ answers: remote }) });
    expect(await saving).toBe(true);

    const saved = useIkigaiStore.getState().ikigaiData;
    expect(saved.ikigaiCoverImage).toBe("new card");
    expect(saved.answers[0].questions[0].answer).toEqual(["Biking"]);
    expect(saved.answers[1].questions[0].answer).toEqual(["Teaching"]);
    expect(setDoc).toHaveBeenLastCalledWith(path, { answers: saved.answers, updatedAt }, { merge: true });
  });

  it("stays busy until the last foreground write settles and ignores rejected changes", async () => {
    const write = Promise.withResolvers<void>();
    setDoc.mockReturnValueOnce(write.promise);
    const saving = updateIkigai({ ikigaiGuidance: "Outdoors" });
    expect(await updateIkigai({ ikigaiImage: "lake" })).toBe(true);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(true);
    write.reject(new Error("unavailable"));
    expect(await saving).toBe(false);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(false);
    expect(useIkigaiStore.getState().ikigaiData).toMatchObject({ ikigaiGuidance: "", ikigaiImage: "lake" });
  });

  it("ignores an acknowledgement after sign-out", async () => {
    const write = Promise.withResolvers<void>();
    setDoc.mockReturnValueOnce(write.promise);
    const saving = updateIkigai({ ikigaiGuidance: "Outdoors" });
    await vi.waitFor(() => expect(setDoc).toHaveBeenCalled());
    useAuthStore.getState().clearAuthDetails();
    resetIkigai();
    write.resolve();
    expect(await saving).toBe(false);
    expect(useIkigaiStore.getState().ikigaiData).toEqual(defaultIkigai);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(false);
  });
});
