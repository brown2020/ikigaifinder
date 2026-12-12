import { describe, expect, it } from "vitest";
import { nextStep, recordAttempt } from "./nextStep";

const statement = "I help neighbors grow food.";
const ideas = [
  { title: "Share seeds", detail: "Offer a neighbor a packet of seeds." },
  { title: "Visit a garden", detail: "Join a community garden tour." },
];
const legacy = {
  statement,
  startedAt: "2026-01-01T00:00:00Z",
  steps: ideas.map((step, index) => ({ ...step, done: index === 0 })),
};

describe("My next step", () => {
  it("starts from the current report and replaces another statement’s attempts", () => {
    const old = recordAttempt(legacy, { stepIndex: 1, detail: "Old plan", feeling: "Curious" });
    expect(nextStep("New", [], old)).toBeNull();
    const first = nextStep("New", ideas, old)!;
    expect(first).toMatchObject({ committed: false, stepIndex: 0, detail: ideas[0].detail });
    const plan = { stepIndex: 1, detail: "Visit on Saturday", feeling: null };
    const saved = recordAttempt(first.experiment, plan);
    expect(saved.attempts).toEqual([plan]);
    expect(nextStep("New", [], saved)).toMatchObject({ committed: true, stepIndex: 1, detail: plan.detail });
  });

  it("resumes unfinished legacy steps and lets a completed one be reflected on without resetting it", () => {
    expect(nextStep(statement, [], legacy)).toMatchObject({ committed: true, stepIndex: 1 });
    const finished = { ...legacy, steps: legacy.steps.map((step) => ({ ...step, done: true })) };
    const current = nextStep(statement, [], finished)!;
    expect(current).toMatchObject({ committed: true, stepIndex: 1 });
    const saved = recordAttempt(current.experiment, { stepIndex: 1, detail: current.detail, feeling: "Neutral" });
    expect(saved).toMatchObject(finished);
    expect(nextStep(statement, [], saved)).toMatchObject({ committed: false, stepIndex: 0 });
  });

  it.each([
    ["Energized", 0, "repeat"],
    ["Curious", 0, "question"],
    ["Neutral", 1, ideas[1].detail],
    ["Drained", 1, "two minutes"],
  ] as const)("uses %s to suggest one follow-up and keeps the reflection when switching", (feeling, index, text) => {
    const first = nextStep(statement, ideas)!;
    const plan = { stepIndex: 0, detail: first.detail, feeling: null };
    const reflection = { ...plan, feeling };
    const saved = recordAttempt(recordAttempt(first.experiment, plan), reflection);
    expect(saved.steps).toEqual(legacy.steps);
    expect(saved.attempts).toEqual([reflection]);
    const followUp = nextStep(statement, [], saved)!;
    expect(followUp).toMatchObject({ committed: false, stepIndex: index });
    expect(followUp.detail).toContain(text);
    expect(followUp.response).toContain(feeling.toLowerCase());
    const edited = { ...plan, detail: "Offer seeds to Sam" };
    expect(recordAttempt(recordAttempt(saved, plan), edited).attempts).toEqual([reflection, edited]);
  });
});
