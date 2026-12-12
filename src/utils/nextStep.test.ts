import { describe, expect, it } from "vitest";
import { nextStep, recordAttempt, stepSuggestions } from "./nextStep";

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
  it("previews alternatives without recording a skip and saves only the chosen step", () => {
    const first = nextStep(statement, ideas)!;
    const suggestions = stepSuggestions(first);
    expect(suggestions.map((step) => step.detail)).toEqual(ideas.map((idea) => idea.detail));
    const { experiment, stepIndex, detail } = suggestions[1];
    expect(experiment.attempts).toBeUndefined();
    const saved = recordAttempt(experiment, { stepIndex, detail, feeling: null });
    expect(saved.attempts).toEqual([{ stepIndex: 1, detail: ideas[1].detail, feeling: null }]);
    const committed = nextStep(statement, [], saved)!;
    expect(stepSuggestions(committed)).toEqual([committed]);
  });

  it("keeps the adaptive suggestion and offers only untried alternatives without its feedback", () => {
    const first = nextStep(statement, [...ideas, { title: "Grow herbs", detail: "Plant basil." }])!;
    const saved = recordAttempt(first.experiment, { stepIndex: 0, detail: first.detail, feeling: "Drained" });
    const followUp = nextStep(statement, [], saved)!;
    expect(stepSuggestions(followUp)).toEqual([
      followUp,
      expect.objectContaining({ stepIndex: 2, detail: "Plant basil.", response: "" }),
    ]);
  });

  it("does not offer a skip to an empty or duplicate suggestion", () => {
    const first = nextStep(statement, [ideas[0], ideas[0], { title: "Empty", detail: " " }])!;
    expect(stepSuggestions(first)).toEqual([first]);
  });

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
