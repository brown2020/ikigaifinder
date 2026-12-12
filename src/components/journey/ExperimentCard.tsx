"use client";

import { useState } from "react";
import { Check, LockKeyhole, Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import { fieldClasses } from "@/components/ui/styles";
import { useIkigaiStore } from "@/zustand";
import { trackJourney } from "@/firebase/analytics";
import { hasCurrentReport } from "@/utils/journey";
import { cn } from "@/utils/cn";
import { nextStep, recordAttempt } from "@/utils/nextStep";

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
      <Step key={statement} {...step} />
    </Card>
  );
}

function useStepEditor({ experiment, stepIndex, detail }: StepProps) {
  const updateIkigai = useIkigaiStore((s) => s.updateIkigai);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState<Feeling | "step" | null>(null);
  const [failed, setFailed] = useState(false);

  const save = async (feeling: Feeling | null) => {
    if (saving) return;
    setSaving(feeling ?? "step");
    setFailed(false);
    try {
      const attempt = {
        stepIndex: draft?.stepIndex ?? stepIndex,
        detail: draft?.detail.trim() ?? detail,
        feeling,
      };
      const ok = await updateIkigai({ ikigaiExperiment: recordAttempt(experiment, attempt) });
      if (!ok) return setFailed(true);
      setDraft(null);
      void trackJourney(feeling ? "reflection_logged" : "experiment_started");
    } catch {
      setFailed(true);
    } finally {
      setSaving(null);
    }
  };

  const toggle = () => {
    setFailed(false);
    setDraft(draft ? null : { stepIndex, detail });
  };
  return { draft, setDraft, failed, saving, save, toggle };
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
  const { experiment, stepIndex, detail, committed } = props;
  const { steps } = experiment;
  const { draft, setDraft, failed, saving, save, toggle } = useStepEditor(props);
  const checkIn = committed && !draft;

  return (
    <>
      {draft ? (
        <StepEditor steps={steps} initial={{ stepIndex, detail }} draft={draft} onChange={setDraft} disabled={!!saving} />
      ) : <StepSummary {...props} />}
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
        <Button
          variant="ghost"
          disabled={!!saving}
          className="px-3 text-sm text-muted-foreground"
          leftIcon={!draft && <Pencil className="size-3.5" aria-hidden="true" />}
          onClick={toggle}
        >
          {draft ? "Cancel" : steps.length > 1 ? "Edit or switch" : "Edit step"}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          We couldn’t save that. Please try again.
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
