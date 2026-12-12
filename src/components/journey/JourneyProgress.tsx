"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { useIkigaiStore } from "@/zustand";
import { completedSteps, isSectionStarted, JOURNEY_STEPS, type JourneyStepKey } from "@/utils/journey";
import { cn } from "@/utils/cn";

const STEP_COLORS: Partial<Record<JourneyStepKey, string>> = {
  passion: "#d9546f",
  profession: "#4a73a8",
  mission: "#2f8a6d",
  vocation: "#c98a1b",
};

const stages = [
  { key: "discover", label: "Discover", href: "/ikigai-finder/quick" },
  { key: "ideas", label: "Imagine", href: "/generate-ikigai" },
  { key: "report", label: "Choose", href: "/generate-ikigai/report" },
  { key: "live", label: "Live it", href: "/dashboard" },
];

export default function JourneyProgress({
  current,
  onSelectSection,
}: {
  current: JourneyStepKey;
  /** Handles clicks on questionnaire sections in place instead of navigating. */
  onSelectSection?: (section: number) => void;
}): React.ReactElement {
  const ikigai = useIkigaiStore((s) => s.ikigaiData);
  const done = completedSteps(ikigai);
  const steps = onSelectSection ? JOURNEY_STEPS.slice(0, 4) : stages;
  const currentIndex = steps.findIndex((s) => s.key === current);

  const isReachable = (index: number) => {
    if (index <= currentIndex) return true;
    if (onSelectSection) return ikigai.answers.slice(0, index).every(isSectionStarted);
    return done.has(index === 2 ? "ideas" : "report");
  };

  return (
    <nav aria-label="Journey progress" className="w-full">
      <ol className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {steps.map((step, index) => {
          const isCurrent = step.key === current;
          const isDone = onSelectSection ? done.has(JOURNEY_STEPS[index].key) : index < currentIndex;
          const reachable = isReachable(index);
          const color = onSelectSection ? STEP_COLORS[JOURNEY_STEPS[index].key] : "var(--shu)";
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
