"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readStreamableValue } from "@ai-sdk/rsc";
import { generateIkigai } from "@/lib/generateIkigai";
import type { FutureRefinement } from "@/lib/validation";
import { mergeIkigaiLists, recentStatements } from "@/utils/ikigaiList";
import { toQuestionSections } from "@/utils/promptUtils";
import type { IkigaiData, QuestionStep } from "@/types";

interface GenerateArgs {
  answers: QuestionStep[];
  current: IkigaiData[];
  guidance?: string;
  refinement?: FutureRefinement;
}

interface UseIkigaiGeneratorReturn {
  /** Streams new statements, merged ahead of `current`. Resolves to the final list, or null on failure. */
  generate: (args: GenerateArgs) => Promise<IkigaiData[] | null>;
  isGenerating: boolean;
  error: string | null;
  clearError: () => void;
}

export function useIkigaiGenerator(
  onUpdate: (list: IkigaiData[]) => void
): UseIkigaiGeneratorReturn {
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runRef = useRef(0);
  const onUpdateRef = useRef(onUpdate);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => () => {
    runRef.current += 1;
  }, []);

  const generate = useCallback(async ({ answers, current, guidance = "", refinement }: GenerateArgs) => {
    const run = ++runRef.current;
    setIsGenerating(true);
    setError(null);
    let latest = current;

    try {
      const stream = await generateIkigai(
        toQuestionSections(answers),
        guidance,
        recentStatements(current),
        refinement
      );
      for await (const batch of readStreamableValue(stream)) {
        if (run !== runRef.current) return null;
        if (!batch?.length) continue;
        latest = mergeIkigaiLists(current, batch);
        onUpdateRef.current(latest);
      }
      if (refinement && latest.length === current.length) {
        setError("Those versions matched ideas you already have. Try again or refine with a different note.");
        return null;
      }
      return latest;
    } catch (err) {
      if (run !== runRef.current) return null;
      const hasNewIdeas = latest.length > current.length;
      // An interrupted RSC stream can surface a minified React error instead of the action's message.
      if (hasNewIdeas) {
        setError("We couldn’t finish all three futures. You can keep the ones below or try again.");
      } else if (err instanceof Error && /^(You must be signed in|You're generating quickly|Your answers couldn't be read)/.test(err.message)) {
        setError(err.message);
      } else {
        setError(refinement
          ? "We couldn’t finish refining this future. Try again to use the same note."
          : "We couldn’t finish creating your futures. Please try again.");
      }
      return hasNewIdeas ? latest : null;
    } finally {
      if (run === runRef.current) setIsGenerating(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { generate, isGenerating, error, clearError };
}
