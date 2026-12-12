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
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      return latest.length > current.length ? latest : null;
    } finally {
      if (run === runRef.current) setIsGenerating(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { generate, isGenerating, error, clearError };
}
