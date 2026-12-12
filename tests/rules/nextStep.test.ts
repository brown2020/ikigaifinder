import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDocFromServer, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { adminDb } from "@/firebase/firebaseAdmin";
import { requireAuth } from "@/lib/auth/session-server";
import { saveNextStep } from "@/lib/saveNextStep";
import { nextStep, recordAttempt } from "@/utils/nextStep";

vi.mock("@/lib/auth/session-server", () => ({ requireAuth: vi.fn() }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { Firestore } = await import("firebase-admin/firestore");
  return { adminDb: new Firestore({ projectId: "demo-ikigaifinder", host: "127.0.0.1:8085", ssl: false }) };
});

delete process.env.FIREBASE_EMULATOR_HUB;
let env: RulesTestEnvironment;
const ref = adminDb.doc("ikigaiUsers/alex/ikigai/main");
const statement = "I help people learn to code.";
const firstSteps = [
  { title: "Contact a Mentor", detail: "Ask a mentor how they got started." },
  { title: "Teach", detail: "Offer to help a student." },
];
const data = {
  ikigaiSelected: { ikigai: statement }, ikigaiReport: { statement, firstSteps }, ikigaiSharableUrl: true,
};
const attempt = { stepIndex: 0, detail: firstSteps[0].detail, feeling: null };
const input = { statement, revision: 0, attempt };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-ikigaifinder", firestore: { host: "127.0.0.1", port: 8085 },
  });
});
beforeEach(async () => {
  vi.mocked(requireAuth).mockResolvedValue({ uid: "alex" });
  await ref.set(data);
});
afterAll(async () => {
  await env?.cleanup();
  await adminDb.terminate();
});

it.each([
  ["41 saved ideas", { ikigaiOptions: Array.from({ length: 41 }, (_, i) => ({ ikigai: `Idea ${i}` })) }],
  ["a legacy field", { oldProperty: true }],
] as const)("saves and reloads a commitment and check-in despite %s", async (_, extra) => {
  await ref.set({ ...data, ...extra });
  const owner = doc(env.authenticatedContext("alex").firestore(), ref.path);
  const initial = nextStep(statement, firstSteps)!;
  await assertFails(setDoc(owner, { ikigaiExperiment: recordAttempt(initial.experiment, attempt) }, { merge: true }));

  const saved = await saveNextStep("alex", input);
  expect(saved).toMatchObject({ revision: 1, attempts: [attempt] });
  const reloaded = (await getDocFromServer(owner)).get("ikigaiExperiment");
  expect(reloaded).toEqual(saved);
  expect(nextStep(statement, firstSteps, reloaded)).toMatchObject({ committed: true, detail: attempt.detail });

  const reflection = { ...attempt, feeling: "Curious" } as const;
  const updated = await saveNextStep("alex", { statement, revision: 1, attempt: reflection });
  expect(updated).toMatchObject({ revision: 2, attempts: [reflection] });
  const latest = await getDocFromServer(owner);
  expect(latest.data()).toEqual({ ...data, ...extra, updatedAt: expect.anything(), ikigaiExperiment: updated });
  expect(nextStep(statement, firstSteps, latest.get("ikigaiExperiment"))?.response).toContain("curious");
});

it("rejects missing or mismatched sessions, invalid steps and premature check-ins", async () => {
  vi.mocked(requireAuth).mockRejectedValueOnce(new Error("signed out"));
  expect(await saveNextStep("alex", input)).toBe("session");
  expect(await saveNextStep("other", input)).toBe("session");
  expect(await saveNextStep("alex", { ...input, statement: "Old purpose" })).toBe("changed");
  expect(await saveNextStep("alex", { ...input, attempt: { ...attempt, stepIndex: 2 } })).toBe("invalid");
  expect(await saveNextStep("alex", { ...input, attempt: { ...attempt, detail: " " } })).toBe("invalid");
  expect(await saveNextStep("alex", { ...input, attempt: { ...attempt, feeling: "Neutral" } })).toBe("changed");
  expect((await ref.get()).data()).toEqual(data);
  await ref.delete();
  expect(await saveNextStep("alex", input)).toBe("changed");
  expect((await ref.get()).exists).toBe(false);
});

it("keeps a newer edit when a stale tab saves or checks in on the previous step", async () => {
  await saveNextStep("alex", input);
  const switched = { stepIndex: 1, detail: "Tutor Sam on Friday.", feeling: null };
  const edited = await saveNextStep("alex", { statement, revision: 1, attempt: switched });
  expect(edited).toMatchObject({ revision: 2, attempts: [switched] });
  expect(await saveNextStep("alex", { ...input, revision: 1 })).toBe("changed");
  expect(await saveNextStep("alex", { statement, revision: 2, attempt: { ...attempt, feeling: "Drained" } })).toBe("changed");
  expect((await ref.get()).get("ikigaiExperiment")).toEqual(edited);
});
