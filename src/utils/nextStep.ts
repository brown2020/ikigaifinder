import type { IkigaiExperiment, IkigaiReport } from "@/types";

type Attempt = NonNullable<IkigaiExperiment["attempts"]>[number];

export function nextStep(
  statement: string,
  firstSteps: IkigaiReport["firstSteps"],
  saved?: IkigaiExperiment | null
) {
  const existing = saved?.statement === statement && saved.steps.length ? saved : null;
  const experiment: IkigaiExperiment = existing ?? {
    statement,
    startedAt: "",
    steps: firstSteps.map((step) => ({ ...step, done: false })),
  };
  const { steps } = experiment;
  if (!steps.length) return null;

  const latest = experiment.attempts?.at(-1);
  const last = latest && steps[latest.stepIndex] ? latest : null;
  const open = steps.findIndex((step) => !step.done);
  // Older experiments were checklists. Even a finished one can still be reflected on.
  const index = last?.stepIndex ?? (open < 0 ? steps.length - 1 : open);
  const other = open >= 0 ? open : (index + 1) % steps.length;

  const suggest = (stepIndex: number, detail: string, response: string) => ({
    experiment, stepIndex, detail, response, committed: false,
  });
  switch (last?.feeling) {
    case "Energized":
      return suggest(
        index,
        "Set aside 15 minutes to repeat just the part you enjoyed most.",
        "You felt energized. See if the same part lights you up a second time."
      );
    case "Curious":
      return suggest(
        index,
        "Send one question about this to someone who has tried it before.",
        "You felt curious. That’s a good reason to look a little closer."
      );
    case "Neutral":
      return suggest(
        other,
        other === index ? "Try this with someone else for ten minutes and see what changes." : steps[other].detail,
        "You felt neutral. A different angle might tell you more."
      );
    case "Drained":
      return suggest(
        other,
        "Take two minutes to sketch the easiest version of this idea. Stop there.",
        "You felt drained. It’s okay to pause or try something smaller."
      );
    default:
      return {
        experiment, stepIndex: index, detail: last?.detail ?? steps[index].detail,
        response: "", committed: Boolean(existing),
      };
  }
}

export function stepSuggestions(current: NonNullable<ReturnType<typeof nextStep>>) {
  const suggestions = [current];
  if (current.committed) return suggestions;

  current.experiment.steps.forEach((step, stepIndex) => {
    if (step.done || stepIndex === current.stepIndex || !step.detail.trim()) return;
    if (suggestions.some(({ detail }) => detail.trim() === step.detail.trim())) return;
    // The reflection response explains the original follow-up, not the alternatives.
    suggestions.push({ ...current, stepIndex, detail: step.detail, response: "" });
  });
  return suggestions;
}

export function recordAttempt(experiment: IkigaiExperiment, attempt: Attempt): IkigaiExperiment {
  const previous = experiment.attempts?.filter((item) => item.feeling !== null) ?? [];
  return {
    statement: experiment.statement,
    startedAt: experiment.startedAt || new Date().toISOString(),
    revision: (experiment.revision ?? 0) + 1,
    steps: experiment.steps.map((step, index) =>
      index === attempt.stepIndex && attempt.feeling ? { ...step, done: true } : step
    ),
    // Keep completed reflections and at most one pending step.
    attempts: [...previous, attempt].slice(-20),
  };
}
