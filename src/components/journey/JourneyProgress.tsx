"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { useIkigaiStore } from "@/zustand";
import { hasCurrentReport, isSectionComplete, isSectionStarted, JOURNEY_STEPS, REFLECTION_SECTIONS, type JourneyStepKey } from "@/utils/journey";
import { cn } from "@/utils/cn";

const STEP_COLORS: Partial<Record<JourneyStepKey, string>> = {
  passion: "#d9546f",
  profession: "#4a73a8",
  mission: "#2f8a6d",
  vocation: "#c98a1b",
};

export default function JourneyProgress({
  current,
  onSelectSection,
}: {
  current: JourneyStepKey;
  /** Handles clicks on questionnaire sections in place instead of navigating. */
  onSelectSection?: (section: number) => void;
}): React.ReactElement {
  const ikigai = useIkigaiStore((s) => s.ikigaiData);
  const steps = onSelectSection ? REFLECTION_SECTIONS : JOURNEY_STEPS;
  const currentIndex = steps.findIndex((s) => s.key === current);

  const isReachable = (index: number) => {
    if (index <= currentIndex) return true;
    if (onSelectSection) return ikigai.answers.slice(0, index).every(isSectionStarted);
    return steps[index].key === "report" ? !!ikigai.ikigaiSelected : hasCurrentReport(ikigai);
  };

  return (
    <nav aria-label="Journey progress" className="w-full">
      <ol className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {steps.map((step, index) => {
          const isCurrent = step.key === current;
          const isDone = onSelectSection ? isSectionComplete(ikigai.answers[index]) : index < currentIndex;
          const reachable = isReachable(index);
          const color = STEP_COLORS[step.key] ?? "var(--shu)";
          const bar = (
            <>
              <span
                className="block h-1.5 rounded-full transition-colors duration-300"
                style={{ backgroundColor: isCurrent || isDone ? color : "#e6ded3", opacity: isDone && !isCurrent ? 0.55 : 1 }}
              />
              <span
                className={cn(
                  "mt-2 flex items-center gap-1 text-[0.68rem] font-medium sm:text-xs",
                  isCurrent ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {isDone && !isCurrent && <Check className="hidden size-3 sm:block" aria-hidden="true" />}
                {step.label}
              </span>
            </>
          );
          const label = `Step ${index + 1}: ${step.label}${isDone ? " (complete)" : ""}`;
          return (
            <li key={step.key}>
              {reachable && !isCurrent ? (
                onSelectSection ? (
                  <button type="button" onClick={() => onSelectSection(index + 1)} aria-label={label} className="block w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {bar}
                  </button>
                ) : (
                  <Link href={step.href} aria-label={label} className="block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {bar}
                  </Link>
                )
              ) : (
                <div aria-current={isCurrent ? "step" : undefined}>
                  <span className="sr-only">{label}</span>
                  <div aria-hidden="true">{bar}</div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
