import { assertFails, initializeTestEnvironment, type RulesTestContext, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDocFromServer, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { adminDb } from "@/firebase/firebaseAdmin";
import { requireAuth } from "@/lib/auth/session-server";
import { saveJourney } from "@/lib/saveJourney";
import { defaultIkigai, fetchIkigaiData, updateIkigaiData } from "@/services/ikigaiService";
import { mergeIkigaiLists, recentIdeas } from "@/utils/ikigaiList";
import type { IkigaiData, IkigaiReport } from "@/types";

const getUser = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth: vi.fn() }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { Firestore } = await import("firebase-admin/firestore");
  return {
    adminAuth: { getUser },
    adminDb: new Firestore({ projectId: "demo-ikigaifinder", host: "127.0.0.1:8085", ssl: false }),
  };
});
vi.mock("@/firebase/firebaseClient", () => ({
  loadFirestore: async () => ({ ...await import("firebase/firestore"), db: owner }),
}));

delete process.env.FIREBASE_EMULATOR_HUB;
let env: RulesTestEnvironment;
let owner: ReturnType<RulesTestContext["firestore"]>;
const ref = adminDb.doc("ikigaiUsers/alex/ikigai/main");
const idea = (i: number): IkigaiData => ({
  ikigai: `My ikigai is to teach group ${i}.`, Passion: 90, Profession: 85, Mission: 80, Vocation: 70, OverallCompatibility: 81,
  future: { title: "Teacher", thread: "Helping others", why: "You love teaching.", moment: "You meet a student.", qualities: ["Kind"] },
});
const ideas = Array.from({ length: 41 }, (_, i) => idea(i));
const report: IkigaiReport = {
  statement: ideas[0].ikigai, summary: "Teaching", circles: [], growthEdge: { circle: "paid", advice: "Offer a lesson" },
  firstSteps: [{ title: "Teach", detail: "Teach one class." }], paths: [],
  keywords: { love: ["Teaching"], skill: [], world: [], paid: [] },
};
const history = [{ ...idea(50), chosenAt: null, replacedAt: "2026-11-01" }];
const existing = {
  ikigaiSelected: ideas[0], ikigaiHistory: history, ikigaiShortlist: [ideas[1]], ikigaiSharableUrl: true,
  ikigaiExperiment: { statement: "Earlier step" }, ikigaiCoverImage: "cover",
};

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-ikigaifinder", firestore: { host: "127.0.0.1", port: 8085 },
  });
  owner = env.authenticatedContext("alex").firestore();
});
beforeEach(async () => {
  vi.mocked(requireAuth).mockResolvedValue({ uid: "alex" });
  getUser.mockReset().mockResolvedValue({ emailVerified: true });
  await ref.set(existing);
});
afterAll(async () => {
  await env?.cleanup();
  await adminDb.terminate();
});

it("requires verification for published replacements, without withdrawing approval on denial", async () => {
  const approval = adminDb.doc("_ikigaiGallery/alex");
  await approval.set({ featured: true });
  const replacement = { ikigaiCoverImage: "generated/alex/new.png" };
  getUser.mockResolvedValue({ emailVerified: false });
  for (const patch of [replacement, { ikigaiCardName: "A" }, { ikigaiCardStatement: "New statement" },
    { ikigaiSelected: ideas[1] }, { ikigaiReport: report }]) {
    expect(await saveJourney("alex", patch)).toBe("rejected");
  }
  expect(getUser).toHaveBeenCalledWith("alex");
  expect((await ref.get()).data()).toEqual(existing);
  expect((await approval.get()).exists).toBe(true);

  getUser.mockResolvedValue({ emailVerified: true });
  expect(await saveJourney("alex", replacement)).toBe("saved");
  expect((await approval.get()).exists).toBe(false);
  expect((await ref.get()).data()).toMatchObject({ ...replacement, ikigaiSharableUrl: true });
});

it("keeps private cards, draft backgrounds, private choices and reports independent of verification", async () => {
  getUser.mockResolvedValue({ emailVerified: false });
  await ref.update({ ikigaiCardStatement: "Original public statement" });
  expect(await saveJourney("alex", { ikigaiImage: "generated/alex/background.jpg" })).toBe("saved");
  expect(await saveJourney("alex", { ikigaiReport: report })).toBe("saved");
  expect(await saveJourney("alex", { ikigaiSelected: ideas[1] })).toBe("saved");
  await ref.update({ ikigaiSharableUrl: false });
  expect(await saveJourney("alex", { ikigaiCoverImage: "generated/alex/private.png" })).toBe("saved");
  expect(getUser).not.toHaveBeenCalled();
});

it("saves 38 + 3 futures, reloads, and chooses one without resending the list", async () => {
  const previous = ideas.slice(0, 38);
  await ref.update({ ikigaiOptions: previous });
  const merged = mergeIkigaiLists(previous, ideas.slice(38));
  const target = doc(owner, ref.path);
  await assertFails(setDoc(target, { ikigaiOptions: merged }, { merge: true }));
  const recent = recentIdeas(merged, existing.ikigaiSelected, existing.ikigaiShortlist, previous[37].ikigai);
  await updateIkigaiData("alex", { ikigaiOptions: recent, ikigaiGuidance: "More creative" });
  const saved = await fetchIkigaiData("alex");
  expect(saved.ikigaiOptions).toHaveLength(40);
  expect(saved.ikigaiOptions.slice(0, 3)).toEqual(ideas.slice(38));
  expect(saved.ikigaiOptions.at(-1)).toEqual(previous[37]);
  expect(saved.ikigaiHistory).toEqual(history);
  await updateIkigaiData("alex", { ikigaiSelected: recent[0] });
  expect((await getDocFromServer(target)).data()).toMatchObject({
    ...existing, ikigaiSelected: recent[0], ikigaiOptions: recent, ikigaiGuidance: "More creative",
  });
});

it("saves a report, stars, answers and choice independently on an owner document with legacy data", async () => {
  await ref.update({ oldProperty: true, ikigaiOptions: ideas });
  const target = doc(owner, ref.path);
  await assertFails(setDoc(target, { ikigaiReport: report }, { merge: true }));
  await updateIkigaiData("alex", { ikigaiReport: report });
  await updateIkigaiData("alex", { ikigaiShortlist: [ideas[2]] });
  const answers = structuredClone(defaultIkigai.answers);
  answers[0].questions[0].answer = ["Teach"];
  await updateIkigaiData("alex", { answers });
  await updateIkigaiData("alex", { ikigaiSelected: ideas[3] });
  expect(await saveJourney("alex", { ikigaiReport: report })).toBe("rejected");
  expect((await getDocFromServer(target)).data()).toMatchObject({
    ...existing, oldProperty: true, ikigaiOptions: ideas, ikigaiReport: report,
    ikigaiSelected: ideas[3], ikigaiShortlist: [ideas[2]],
  });
  expect((await fetchIkigaiData("alex")).answers).toEqual(answers);
});

it("only accepts bounded owner updates and never changes sharing or next steps", async () => {
  vi.mocked(requireAuth).mockRejectedValueOnce(new Error("signed out"));
  expect(await saveJourney("alex", { ikigaiOptions: [] })).toBe("no-session");
  expect(await saveJourney("someone-else", { ikigaiOptions: [] })).toBe("rejected");
  expect(await saveJourney("alex", { ikigaiOptions: ideas })).toBe("rejected");
  expect(await saveJourney("alex", { ikigaiShortlist: ideas.slice(0, 21) })).toBe("rejected");
  const invalid = { ikigaiOptions: [], ikigaiSharableUrl: false, ikigaiExperiment: null };
  expect(await saveJourney("alex", invalid)).toBe("rejected");
  expect((await ref.get()).data()).toEqual(existing);
});
