import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveJourney } from "@/lib/saveJourney";
import { saveNextStep } from "@/lib/saveNextStep";
import { defaultIkigai } from "@/services/ikigaiService";
import { useAuthStore } from "./useAuthStore";
import { selectIsSaving, useIkigaiStore } from "./useIkigaiStore";

const { setDoc, getDoc, updatedAt } = vi.hoisted(() => ({
  setDoc: vi.fn(),
  getDoc: vi.fn(),
  updatedAt: { seconds: 123, nanoseconds: 0 },
}));

vi.mock("@/lib/saveJourney", () => ({ saveJourney: vi.fn() }));
vi.mock("@/lib/saveNextStep", () => ({ saveNextStep: vi.fn() }));
vi.mock("@/firebase/firebaseClient", () => ({
  loadFirestore: async () => ({
    db: {},
    doc: (_db: unknown, path: string) => path,
    setDoc,
    getDoc,
    Timestamp: { now: () => updatedAt },
  }),
}));

const { updateIkigai, resetIkigai, saveStep } = useIkigaiStore.getState();
const path = "ikigaiUsers/alex/ikigai/main";
const statement = "I help people learn to code.";
const selection = { ikigai: statement, Passion: 80, Profession: 90, Mission: 75, Vocation: 95, OverallCompatibility: 85 };
const attempt = { stepIndex: 0, detail: "Contact a mentor.", feeling: null };
const input = { statement, revision: 0, attempt };
const experiment = {
  statement, revision: 1, startedAt: "2026-12-01", attempts: [attempt],
  steps: [{ title: "Get advice", detail: attempt.detail, done: false }],
};

describe("ikigai saves", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(saveJourney).mockResolvedValue("saved");
    useAuthStore.setState({ uid: "alex" });
    resetIkigai();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("allows private saves after unpublishing and ignores stale confirmations from another user", () => {
    const { recordPublication } = useIkigaiStore.getState();
    recordPublication("alex", true);
    expect(useIkigaiStore.getState().ikigaiData.ikigaiSharableUrl).toBe(true);
    recordPublication("alex", false);
    recordPublication("sam", true);
    expect(useIkigaiStore.getState().ikigaiData.ikigaiSharableUrl).toBe(false);
    expect(saveJourney).not.toHaveBeenCalled();
  });

  it("writes explicit clears without sending unrelated fields or changing sharing", async () => {
    useIkigaiStore.setState({
      ikigaiData: { ...defaultIkigai, ikigaiCoverImage: "cover", ikigaiSharableUrl: true },
    });
    const changes = { id: "stale", ikigaiOptions: [], ikigaiSelected: null, ikigaiSharableUrl: false, ikigaiExperiment: experiment };
    expect(await updateIkigai(changes)).toBe(true);
    expect(saveJourney).toHaveBeenCalledWith("alex", { ikigaiOptions: [], ikigaiSelected: null });
    expect(setDoc).not.toHaveBeenCalled();
    expect(useIkigaiStore.getState().ikigaiData).toMatchObject({
      ikigaiCoverImage: "cover", ikigaiSharableUrl: true,
    });
  });

  it("shows only acknowledged steps and never repeats the write through the client SDK", async () => {
    useIkigaiStore.setState({ ikigaiData: { ...defaultIkigai, ikigaiSelected: selection } });
    vi.mocked(saveNextStep).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(experiment);
    expect(await saveStep(input)).toBe("unavailable");
    expect(useIkigaiStore.getState().ikigaiData.ikigaiExperiment).toBeUndefined();
    expect(await saveStep(input)).toBeNull();
    expect(saveNextStep).toHaveBeenCalledWith("alex", input);
    expect(useIkigaiStore.getState().ikigaiData.ikigaiExperiment).toEqual(experiment);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(false);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("ignores a late step save after switching accounts", async () => {
    useIkigaiStore.setState({ ikigaiData: { ...defaultIkigai, ikigaiSelected: selection } });
    const write = Promise.withResolvers<typeof experiment>();
    vi.mocked(saveNextStep).mockReturnValueOnce(write.promise);
    const saving = saveStep(input);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(true);
    useAuthStore.setState({ uid: "sam" });
    resetIkigai();
    write.resolve(experiment);
    expect(await saving).toBe("session");
    expect(useIkigaiStore.getState().ikigaiData).toEqual(defaultIkigai);
  });

  it("does not retry rejected or unauthenticated protected writes through the client", async () => {
    vi.mocked(saveJourney).mockResolvedValueOnce("rejected").mockResolvedValueOnce("no-session");
    expect(await updateIkigai({ answers: defaultIkigai.answers })).toBe(false);
    expect(await updateIkigai({ ikigaiSelected: selection })).toBe(false);
    expect(setDoc).not.toHaveBeenCalled();
    expect(useIkigaiStore.getState().ikigaiData.ikigaiSelected).toBeNull();
  });

  it("adopts a guest draft while the session cookie is still being established", async () => {
    vi.mocked(saveJourney).mockResolvedValueOnce("no-session");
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
    expect(saveJourney).toHaveBeenLastCalledWith("alex", { answers: saved.answers });
  });

  it("stays busy until the last foreground write settles and ignores rejected changes", async () => {
    const write = Promise.withResolvers<"saved">();
    vi.mocked(saveJourney).mockReturnValueOnce(write.promise);
    const saving = updateIkigai({ ikigaiGuidance: "Outdoors" });
    expect(await updateIkigai({ ikigaiImage: "lake" })).toBe(true);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(true);
    write.reject(new Error("unavailable"));
    expect(await saving).toBe(false);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(false);
    expect(useIkigaiStore.getState().ikigaiData).toMatchObject({ ikigaiGuidance: "", ikigaiImage: "lake" });
  });

  it("ignores an acknowledgement after sign-out", async () => {
    const write = Promise.withResolvers<"saved">();
    vi.mocked(saveJourney).mockReturnValueOnce(write.promise);
    const saving = updateIkigai({ ikigaiGuidance: "Outdoors" });
    await vi.waitFor(() => expect(saveJourney).toHaveBeenCalled());
    useAuthStore.getState().clearAuthDetails();
    resetIkigai();
    write.resolve("saved");
    expect(await saving).toBe(false);
    expect(useIkigaiStore.getState().ikigaiData).toEqual(defaultIkigai);
    expect(selectIsSaving(useIkigaiStore.getState())).toBe(false);
  });
});
