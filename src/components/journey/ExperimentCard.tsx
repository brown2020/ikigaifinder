"use client";

import { useState } from "react";
import { Check, LockKeyhole, Pencil, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import { fieldClasses } from "@/components/ui/styles";
import { useIkigaiStore } from "@/zustand";
import { trackJourney } from "@/firebase/analytics";
import { hasCurrentReport } from "@/utils/journey";
import { cn } from "@/utils/cn";
import { nextStep, stepSuggestions } from "@/utils/nextStep";
import type { NextStepSaveError } from "@/types";

const SAVE_ERRORS: Record<NextStepSaveError, string> = {
  session: "Please sign in again to save your next step.",
  changed: "Your purpose or next step changed. Refresh the page to see the latest version.",
  invalid: "Choose a step and describe it in 1 to 240 characters.",
  unavailable: "We couldn’t confirm your save. Check your connection and try again.",
};

const FEELINGS = ["Energized", "Curious", "Neutral", "Drained"] as const;
type Feeling = (typeof FEELINGS)[number];
type StepProps = NonNullable<ReturnType<typeof nextStep>>;
type Draft = Pick<StepProps, "stepIndex" | "detail">;

export default function ExperimentCard({ className }: { className?: string }) {
  const ikigai = useIkigaiStore((s) => s.ikigaiData);
  const statement = ikigai.ikigaiSelected?.ikigai;
  if (!statement) return null;
  const report = hasCurrentReport(ikigai) ? ikigai.ikigaiReport : null;
  const step = nextStep(statement, report?.firstSteps ?? [], ikigai.ikigaiExperiment);
  if (!step) return null;

  return (
    <Card className={cn("p-5 sm:p-6", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">My next step</h2>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <LockKeyhole className="size-3" aria-hidden="true" /> Private
        </span>
      </div>
      <Step key={`${statement}:${step.experiment.revision ?? 0}`} {...step} />
    </Card>
  );
}

function useStepEditor(initial: StepProps) {
  const saveStep = useIkigaiStore((s) => s.saveStep);
  const suggestions = stepSuggestions(initial);
  const [position, setPosition] = useState(0);
  const step = suggestions[position] ?? initial;
  const { experiment, stepIndex, detail } = step;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState<Feeling | "step" | null>(null);
  const [error, setError] = useState<NextStepSaveError | null>(null);

  const save = async (feeling: Feeling | null) => {
    if (saving) return;
    setSaving(feeling ?? "step");
    setError(null);
    try {
      const failure = await saveStep({
        statement: experiment.statement,
        revision: experiment.revision ?? 0,
        attempt: {
          stepIndex: draft?.stepIndex ?? stepIndex,
          detail: draft?.detail.trim() ?? detail,
          feeling,
        },
      });
      if (failure) return setError(failure);
      setDraft(null);
      void trackJourney(feeling ? "reflection_logged" : "experiment_started");
    } finally {
      setSaving(null);
    }
  };

  const toggle = () => {
    setError(null);
    setDraft(draft ? null : { stepIndex, detail });
  };
  const skip = () => {
    setError(null);
    setPosition((index) => (index + 1) % suggestions.length);
  };
  return { step, draft, setDraft, error, saving, save, toggle, skip, canSkip: !draft && suggestions.length > 1 };
}

function StepSummary({ experiment, stepIndex, detail, committed, response }: StepProps) {
  const step = experiment.steps[stepIndex];
  return (
    <div role="status">
      {response && (
        <p className="mt-4 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-hover">{response}</p>
      )}
      {committed && (
        <p className="mt-4 flex items-center gap-1.5 text-sm font-medium text-success">
          <Check className="size-4" aria-hidden="true" />
          {!experiment.attempts?.length && step.done ? "You tried this" : "Saved. Come back after you try it."}
        </p>
      )}
      <h3 className="mt-3 font-display text-2xl font-semibold leading-tight wrap-anywhere">{step.title}</h3>
      <p className="mt-2 max-w-prose leading-relaxed text-muted-foreground wrap-anywhere">{detail}</p>
    </div>
  );
}

function Step(props: StepProps) {
  const { step, draft, setDraft, error, saving, save, toggle, skip, canSkip } = useStepEditor(props);
  const { experiment, stepIndex, detail, committed } = step;
  const { steps } = experiment;
  const checkIn = committed && !draft;

  return (
    <>
      {draft ? (
        <StepEditor steps={steps} initial={{ stepIndex, detail }} draft={draft} onChange={setDraft} disabled={!!saving} />
      ) : <StepSummary {...step} />}
      {checkIn && (
        <fieldset className="mt-5" disabled={!!saving}>
          <legend className="text-sm font-medium">How did that feel?</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {FEELINGS.map((feeling) => (
              <Button
                key={feeling}
                variant="neutral"
                className="px-4 text-sm"
                onClick={() => save(feeling)}
                isLoading={saving === feeling}
              >
                {feeling}
              </Button>
            ))}
          </div>
        </fieldset>
      )}
      <div className={cn("flex flex-wrap items-center gap-2", checkIn ? "mt-2" : "mt-5")}>
        {!checkIn && (
          <Button
            disabled={!!saving || (draft !== null && !draft.detail.trim())}
            isLoading={saving === "step"}
            loadingText="Saving…"
            onClick={() => save(null)}
          >
            I’ll try this
          </Button>
        )}
        {canSkip && (
          <Button
            variant="neutral"
            disabled={!!saving}
            className="px-3 text-sm"
            title="Show another suggestion"
            rightIcon={<SkipForward className="size-3.5" aria-hidden="true" />}
            onClick={skip}
          >
            Skip
          </Button>
        )}
        <Button
          variant="ghost"
          disabled={!!saving}
          className="px-3 text-sm text-muted-foreground"
          leftIcon={!draft && <Pencil className="size-3.5" aria-hidden="true" />}
          onClick={toggle}
        >
          {draft ? "Cancel" : !canSkip && steps.length > 1 ? "Edit or switch" : "Edit"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {SAVE_ERRORS[error]}
        </p>
      )}
    </>
  );
}

function StepEditor({ steps, initial, draft, onChange, disabled }: {
  steps: StepProps["experiment"]["steps"];
  initial: Draft;
  draft: Draft;
  onChange: (draft: Draft) => void;
  disabled: boolean;
}) {
  return (
    <div className="mt-4 space-y-3">
      {steps.length > 1 && (
        <label className="block text-sm font-medium">
          Choose an idea
          <select
            className={cn(fieldClasses, "mt-1.5 h-11")}
            disabled={disabled}
            value={draft.stepIndex}
            onChange={(event) => {
              const index = Number(event.target.value);
              onChange(index === initial.stepIndex ? initial : { stepIndex: index, detail: steps[index].detail });
            }}
          >
            {steps.map((step, index) => <option key={`${step.title}-${step.detail}`} value={index}>{step.title}</option>)}
          </select>
        </label>
      )}
      <Textarea
        label="What will you try?"
        value={draft.detail}
        onChange={(event) => onChange({ ...draft, detail: event.target.value })}
        maxLength={240}
        disabled={disabled}
      />
    </div>
  );
}
