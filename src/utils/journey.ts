import type { Ikigai, QuestionStep } from "@/types";
import { QUICK_QUESTION_IDS } from "@/constants/questions";

export const REFLECTION_SECTIONS = [
  { key: "passion", label: "Love", href: "/ikigai-finder?step=1" },
  { key: "profession", label: "Strengths", href: "/ikigai-finder?step=2" },
  { key: "mission", label: "World", href: "/ikigai-finder?step=3" },
  { key: "vocation", label: "Livelihood", href: "/ikigai-finder?step=4" },
] as const;

export const JOURNEY_STEPS = [
  { key: "discover", label: "Discover", href: "/ikigai-finder/quick" },
  { key: "ideas", label: "Imagine", href: "/generate-ikigai" },
  { key: "report", label: "Choose", href: "/generate-ikigai/report" },
  { key: "live", label: "Live it", href: "/dashboard" },
] as const;

/** Shown when a guest finishes answering and needs an account to see ideas. */
export const SIGN_UP_PROMPT = {
  title: "Your answers are ready",
  body: "Create a free account to see what connects your answers and explore three possible futures. Your answers come with you.",
};

export type JourneyStepKey = (typeof JOURNEY_STEPS | typeof REFLECTION_SECTIONS)[number]["key"];

const hasAnswer = (answer: string[] | undefined) => Boolean(answer?.some((a) => a.trim().length > 0));

export function isSectionComplete(step: QuestionStep | undefined): boolean {
  return Boolean(step?.questions.every((q) => hasAnswer(q.answer)));
}

export function isSectionStarted(step: QuestionStep | undefined): boolean {
  return Boolean(step?.questions.some((q) => hasAnswer(q.answer)));
}

/** Ideas need at least one answer in every circle (the quick path's minimum). */
export function canGenerate(answers: QuestionStep[]): boolean {
  return answers.length > 0 && answers.every(isSectionStarted);
}

/** 1-based index of the first section with no answers at all, or null. */
export function firstUnstartedSection(answers: QuestionStep[]): number | null {
  const index = answers.findIndex((step) => !isSectionStarted(step));
  return index === -1 ? null : index + 1;
}

export function isSurveyComplete(answers: QuestionStep[]): boolean {
  return answers.length > 0 && answers.every(isSectionComplete);
}

/** 1-based index of the first unanswered section, or null when all are answered. */
export function firstIncompleteSection(answers: QuestionStep[]): number | null {
  const index = answers.findIndex((step) => !isSectionComplete(step));
  return index === -1 ? null : index + 1;
}

/** Whether the saved report was written for the currently selected statement. */
export function hasCurrentReport(ikigai: Ikigai): boolean {
  return Boolean(ikigai.ikigaiReport && ikigai.ikigaiReport.statement === ikigai.ikigaiSelected?.ikigai);
}

/** Where a returning user should pick up. */
export function resumeHref(ikigai: Ikigai): string {
  if (!ikigai.answers.some(isSectionStarted)) return "/ikigai-finder/quick";
  const section = firstUnstartedSection(ikigai.answers);
  if (section) {
    const fullReflection = ikigai.answers.some((step) =>
      step.questions.some((q) => q.id !== QUICK_QUESTION_IDS[step.id] && hasAnswer(q.answer))
    );
    return fullReflection ? `/ikigai-finder?step=${section}` : "/ikigai-finder/quick";
  }
  if (!ikigai.ikigaiSelected) return "/generate-ikigai";
  return "/generate-ikigai/report";
}
