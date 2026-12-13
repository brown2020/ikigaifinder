"use server";

import { createStreamableValue } from "@ai-sdk/rsc";
import { Output, streamText } from "ai";
import { openai } from "@ai-sdk/openai";
import { GENERATION_TIMEOUT_MS, TEXT_MODEL, TEXT_PROVIDER_OPTIONS } from "@/constants/ai";
import { z } from "zod";
import { IKIGAI_SYSTEM_PROMPT } from "@/constants/systemPrompt";
import { requireAuth } from "@/lib/auth/session-server";
import { emailVerificationError } from "@/lib/auth/verified-email";
import { rateLimitAI } from "./rateLimit";
import { generateIkigaiSchema, sanitizeInput, type FutureRefinement } from "./validation";
import { FUTURES_PER_RUN } from "@/utils/ikigaiList";
import type { IkigaiData } from "@/types";
import type { QuestionSection } from "@/utils/promptUtils";

const score = z.number().int().min(0).max(100);
const statementSchema = z.object({
  thread: z.string().trim().min(1).max(360).nullable(),
  title: z.string().trim().min(1).max(60),
  qualities: z.array(z.string().trim().min(1).max(24)).length(3),
  statement: z.string().trim().min(10).max(400).describe('One plain sentence of 10 to 22 words starting with "My ikigai is to"'),
  why: z.string().trim().min(1).max(240),
  moment: z.string().trim().min(1).max(260),
  passion: score,
  mission: score,
  vocation: score,
  profession: score,
  overall: score,
});

function toIkigaiData(s: z.infer<typeof statementSchema>, thread: string): IkigaiData {
  return {
    ikigai: s.statement.trim().replace(/^my ikigai is to\s*/i, "My ikigai is to "),
    future: { thread, title: s.title, qualities: s.qualities, why: s.why, moment: s.moment },
    Passion: s.passion,
    Mission: s.mission,
    Vocation: s.vocation,
    Profession: s.profession,
    OverallCompatibility: s.overall,
  };
}

function refinementPrompt(source: FutureRefinement) {
  const original = {
    statement: sanitizeInput(source.statement),
    title: source.title && sanitizeInput(source.title),
    why: source.why && sanitizeInput(source.why),
    moment: source.moment && sanitizeInput(source.moment),
  };
  return [
    `Future they want to refine: ${JSON.stringify(original)}`,
    `Their note (highest priority guidance): ${JSON.stringify(sanitizeInput(source.note))}`,
    "Stay close to this future in every variation. Keep what feels right, change what feels off, and leave out what they rejected.",
    "Show distinct ways to live that direction, not unrelated alternatives. Do not quote the note.",
  ].join("\n");
}

/**
 * Streams ikigai statements for the signed-in user's answers. The streamable
 * value is the cumulative list of completed statements, so the client can
 * render each one as soon as it is fully generated.
 *
 * @param questions  Answers grouped by questionnaire section.
 * @param guidance   Optional free-text steer from the user.
 * @param existing   Statements already shown, so new ones don't repeat them.
 * @param refinement One future and the person's note for this request only.
 */
export async function generateIkigai(
  questions: QuestionSection[],
  guidance = "",
  existing: string[] = [],
  refinement?: FutureRefinement
) {
  const deadline = AbortSignal.timeout(GENERATION_TIMEOUT_MS);
  let uid: string;
  try {
    ({ uid } = await requireAuth());
  } catch {
    throw new Error("You must be signed in to generate ikigai statements.");
  }

  const denied = await emailVerificationError(uid);
  if (denied) throw new Error(denied.error);

  const rateLimit = await rateLimitAI(uid);
  if (!rateLimit.success) {
    throw new Error(
      `You're generating quickly. Try again in ${Math.ceil(rateLimit.resetIn / 1000)} seconds.`
    );
  }

  const parsed = generateIkigaiSchema.safeParse({ questions, customPrompt: guidance, existing, refinement });
  if (!parsed.success) {
    throw new Error("Your answers couldn't be read. Please review them and try again.");
  }

  const sections = parsed.data.questions.map((section) => ({
    circle: section.id,
    answers: section.questions.map((q) => ({
      question: q.question,
      answer: q.answer.map(sanitizeInput).join(", "),
    })),
  }));
  const cleanGuidance = sanitizeInput(parsed.data.customPrompt);
  const avoid = parsed.data.existing.map(sanitizeInput);
  const source = parsed.data.refinement;
  const avoidInstruction = source
    ? "Avoid repeating these exact statements, not their themes:"
    : "They have already seen these statements. Do not repeat them; take fresh angles still grounded in their answers:";

  const prompt = [
    `Questionnaire answers:\n${JSON.stringify(sections, null, 2)}`,
    source ? refinementPrompt(source) : cleanGuidance && `Guidance from the person (highest priority, follow it closely): ${cleanGuidance}`,
    avoid.length > 0 && `${avoidInstruction}\n${avoid.map((s) => `- ${s}`).join("\n")}`,
    `Write exactly ${FUTURES_PER_RUN} distinct possible futures. Begin the first with the thread connecting their answers.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const stream = createStreamableValue<IkigaiData[]>([]);

  (async () => {
    try {
      const result = streamText({
        model: openai(TEXT_MODEL),
        abortSignal: deadline,
        system: IKIGAI_SYSTEM_PROMPT,
        prompt,
        providerOptions: TEXT_PROVIDER_OPTIONS,
        output: Output.array({ element: statementSchema, name: "ikigai_statements" }),
      });

      const collected: IkigaiData[] = [];
      let thread = "";
      for await (const element of result.elementStream) {
        // Keep the observation with each option so deduping or clearing the first can't lose it.
        thread ||= element.thread ?? "";
        collected.push(toIkigaiData(element, thread));
        stream.update([...collected]);
        if (collected.length === FUTURES_PER_RUN) break;
      }
      if (collected.length < FUTURES_PER_RUN) deadline.throwIfAborted();
      if (collected.length === 0) {
        throw new Error("No statements were generated");
      }
      stream.done();
    } catch (error) {
      // Provider errors may include the submitted note and questionnaire.
      console.error("Ikigai generation failed:", deadline.aborted ? "timeout" : error instanceof Error ? error.name : "Unknown error");
      stream.error(new Error("We couldn't generate ideas just now. Please try again."));
    }
  })();

  return stream.value;
}
