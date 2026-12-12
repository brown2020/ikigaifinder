import { IKIGAI_CIRCLES } from "@/constants/ikigai";
import { QUICK_QUESTION_IDS } from "@/constants/questions";
import type { QuestionStep } from "@/types";

export function quickQuestions(steps: QuestionStep[]) {
  return IKIGAI_CIRCLES.flatMap((circle) => {
    const section = steps.find((step) => step.id === circle.stepId);
    const question = section?.questions.find((q) => q.id === QUICK_QUESTION_IDS[circle.stepId]);
    return question ? [{ circle, question }] : [];
  });
}

export function toQuickAnswers(values: Record<string, string>, stored: QuestionStep[]): QuestionStep[] {
  return stored.map((section) => ({
    ...section,
    questions: section.questions.map((q) => {
      if (q.id !== QUICK_QUESTION_IDS[section.id]) return q;
      const text = values[String(q.id)]?.trim();
      return { ...q, answer: text ? [text] : [] };
    }),
  }));
}

export function validateQuickAnswer(text: string) {
  if (!text.trim()) return "A few words are enough. What comes to mind?";
  if (text.length > 2000) return "Please keep this under 2,000 characters.";
  return true;
}

/** A completed reflection opens on the map, one step after the last question. */
export function firstOpenPrompt(answers: string[]): number {
  const index = answers.findIndex((text) => validateQuickAnswer(text) !== true);
  return index === -1 ? answers.length : index;
}
