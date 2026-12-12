import { describe, expect, it } from "vitest";
import { STEPPER_QUESTIONS_JSON } from "@/constants/questions";
import { resumeHref } from "./journey";
import { firstOpenPrompt, quickQuestions, toQuickAnswers, toggleStarter, validateQuickAnswer } from "./quickReflection";

describe("quick reflection", () => {
  it("resumes the short path unless answers go beyond the four starter prompts", () => {
    const answers = toQuickAnswers({ activities: "Reading" }, STEPPER_QUESTIONS_JSON);
    const saved = {
      answers, id: "main", ikigaiOptions: [], ikigaiSelected: null,
      ikigaiGuidance: "", ikigaiImage: "", ikigaiCoverImage: "",
    };
    expect(resumeHref(saved)).toBe("/ikigai-finder/quick");
    answers[0].questions[1].answer = ["Writing"];
    expect(resumeHref(saved)).toBe("/ikigai-finder?step=2");
  });

  it("combines several suggestions with free writing and removes only the matching line", () => {
    const personal = "Listening to music, especially piano\nPlaying for my family";
    const answer = toggleStarter(toggleStarter(personal, "Listening"), "Teaching");
    expect(answer).toBe(`${personal}\nListening\nTeaching`);
    expect(toggleStarter(answer, "Listening")).toBe(`${personal}\nTeaching`);
    expect(toggleStarter(toggleStarter("", "Listening"), "Listening")).toBe("");
  });

  it("maps the four existing written answers to their circles in map order", () => {
    const questions = quickQuestions([...STEPPER_QUESTIONS_JSON].reverse());
    expect(questions.map(({ circle, question }) => [circle.id, question.id])).toEqual([
      ["love", "activities"],
      ["skill", "easy_tasks"],
      ["world", "problems_to_solve"],
      ["paid", "marketable_skills"],
    ]);
  });

  it("resumes at the first unfinished prompt or opens the map for a complete draft", () => {
    expect(firstOpenPrompt(["Cooking", "  ", "Community", ""])).toBe(1);
    expect(firstOpenPrompt(["Cooking", "Teaching", "Community", "Classes"])).toBe(4);
  });

  it("keeps overlong drafts editable instead of skipping to the map", () => {
    expect(validateQuickAnswer("a".repeat(2000))).toBe(true);
    expect(firstOpenPrompt(["a".repeat(2001), "Teaching", "Community", "Classes"])).toBe(0);
  });

  it("trims and clears quick answers without losing longer reflection answers", () => {
    const stored = structuredClone(STEPPER_QUESTIONS_JSON);
    const [activity, other] = stored[0].questions;
    activity.answer = ["Walking"];
    other.answer = ["Working on my garden"];
    const edited = toQuickAnswers({ activities: "  Cooking  ", easy_tasks: " " }, stored);
    expect(edited[0].questions[0].answer).toEqual(["Cooking"]);
    expect(edited[0].questions[1].answer).toEqual(["Working on my garden"]);
    expect(quickQuestions(edited)[1].question.answer).toEqual([]);
    expect(activity.answer).toEqual(["Walking"]);
  });
});
