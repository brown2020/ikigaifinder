"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { ArrowLeft, ArrowRight } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import IkigaiDiagram from "@/components/ikigai/IkigaiDiagram";
import { CIRCLE_BY_STEP, type CircleId } from "@/constants/ikigai";
import { selectIsSaving, useAuthStore, useIkigaiStore, useUIStore } from "@/zustand";
import { firstIncompleteSection, isSectionComplete, SIGN_UP_PROMPT, type JourneyStepKey } from "@/utils/journey";
import type { QuestionStep } from "@/types";
import { sameAnswers, useAnswerAutosave } from "@/hooks/use-answer-autosave";
import AnswerField from "./AnswerField";
import AutosaveStatus from "./AutosaveStatus";
import JourneyActions from "./JourneyActions";
import JourneyProgress from "./JourneyProgress";
import TagInput from "./TagInput";

type FormValues = Record<string, string | string[]>;

function toFormValues(steps: QuestionStep[]): FormValues {
  const values: FormValues = {};
  steps.forEach((step) =>
    step.questions.forEach((q) => {
      const answer = q.answer ?? [];
      values[String(q.id)] = q.type === "select-tags" ? answer : answer.join("\n");
    })
  );
  return values;
}

function toAnswer(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value.map((v) => v.trim()).filter(Boolean);
  const text = (value ?? "").trim();
  return text ? [text] : [];
}

function toAnswers(values: FormValues, stored: QuestionStep[]): QuestionStep[] {
  return stored.map((s) => ({
    ...s,
    questions: s.questions.map((q) => ({ ...q, answer: toAnswer(values[String(q.id)]) })),
  }));
}

function clampStep(raw: string | null, fallback: number, total: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= total ? n : fallback;
}

export default function Questionnaire(): React.ReactElement {
  const router = useRouter();
  const searchParams = useSearchParams();
  const stored = useIkigaiStore((s) => s.ikigaiData.answers);
  const updateIkigai = useIkigaiStore((s) => s.updateIkigai);
  const isSaving = useIkigaiStore(selectIsSaving);
  const isGuest = !useAuthStore((s) => s.uid);
  const openAuthModal = useUIStore((s) => s.openAuthModal);

  const total = stored.length;
  const [step, setStep] = useState(() =>
    clampStep(searchParams.get("step"), firstIncompleteSection(stored) ?? 1, total)
  );
  const section = stored[step - 1];
  const circle = CIRCLE_BY_STEP[section.id as keyof typeof CIRCLE_BY_STEP];

  const defaultValues = useMemo(() => toFormValues(stored), [stored]);
  const { control, register, handleSubmit, getValues, setValue, watch, formState: { errors } } = useForm<FormValues>({
    defaultValues,
    mode: "onTouched",
  });
  const { state: autosave, base: answerBase } = useAnswerAutosave(watch, getValues, toAnswers);
  // Autosave keeps the store current, so compare against what was saved when the page opened.
  const [answersAtOpen] = useState(stored);

  const appendDictation = (id: string, text: string) => {
    const current = String(getValues(id) ?? "").trim();
    setValue(id, current ? `${current} ${text}` : text, { shouldDirty: true, shouldValidate: true });
  };

  const activeCircles = useMemo(() => {
    const map: Partial<Record<CircleId, boolean>> = {};
    stored.forEach((s) => {
      const c = CIRCLE_BY_STEP[s.id as keyof typeof CIRCLE_BY_STEP];
      if (c) map[c.id] = isSectionComplete(s);
    });
    return map;
  }, [stored]);

  const buildAnswers = (values: FormValues): QuestionStep[] => toAnswers(values, stored);

  const goTo = (next: number) => {
    setStep(next);
    router.replace(`/ikigai-finder?step=${next}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const onSubmit = async (values: FormValues) => {
    const answers = buildAnswers(values);
    const changed = !sameAnswers(answers, stored);
    const isLast = step === total;

    // New answers deserve fresh ideas; a card made from old ideas stays on the dashboard.
    const refresh = isLast && answers.every(isSectionComplete) && !sameAnswers(answers, answersAtOpen);
    if (changed || refresh) {
      const ok = await updateIkigai(refresh ? { answers, ikigaiOptions: [], ikigaiSelected: null } : { answers }, { base: answerBase() });
      if (!ok) {
        toast.error("We couldn't save your answers. Check your connection and try again.");
        return;
      }
    }

    if (!isLast) goTo(step + 1);
    else if (isGuest) openAuthModal("/generate-ikigai", SIGN_UP_PROMPT);
    else router.push("/generate-ikigai");
  };

  const onBack = async () => {
    const answers = buildAnswers(getValues());
    if (!sameAnswers(answers, stored)) void updateIkigai({ answers }, { base: answerBase() });
    goTo(step - 1);
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-8 sm:px-8 sm:pt-10">
      <JourneyProgress current={section.id as JourneyStepKey} onSelectSection={goTo} />

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <aside className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow style={{ color: circle?.ink }}>Part {step} of {total}</Eyebrow>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            {section.title}
          </h1>
          <p className="mt-4 max-w-md text-lg text-muted-foreground">{section.description}</p>
          {isGuest && (
            <p className="mt-4 max-w-md text-sm text-muted-foreground">
              No account needed yet. Your answers stay on this device until you sign up to see your ideas.
            </p>
          )}
          <div className="mt-8 hidden max-w-[300px] lg:block">
            <IkigaiDiagram active={activeCircles} highlight={circle?.id} centerActive={false} showLabels />
          </div>
        </aside>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Card className="divide-y divide-border">
            {section.questions.map((q, i) => {
              const id = String(q.id);
              const error = errors[id]?.message as string | undefined;
              const describedBy = error ? `${id}-error` : undefined;
              return (
                <div key={id} className="p-6 sm:p-8">
                  <label id={`${id}-label`} htmlFor={id} className="flex gap-3 font-display text-lg font-medium leading-snug sm:text-xl">
                    <span className="mt-0.5 text-sm font-sans font-semibold tabular-nums" style={{ color: circle?.ink }}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>{q.label}</span>
                  </label>
                  <div className="mt-4 sm:pl-8">
                    {q.type === "select-tags" ? (
                      <Controller
                        name={id}
                        control={control}
                        rules={{
                          validate: (v) =>
                            (Array.isArray(v) && v.length > 0) || String(q.validation.required),
                        }}
                        render={({ field }) => (
                          <TagInput
                            id={id}
                            value={Array.isArray(field.value) ? field.value : []}
                            onChange={field.onChange}
                            suggestions={q.options ?? []}
                            max={q.validation.maxLength}
                            placeholder={q.placeholder}
                            invalid={Boolean(error)}
                            describedBy={describedBy}
                          />
                        )}
                      />
                    ) : (
                      <AnswerField
                        id={id}
                        placeholder={q.placeholder}
                        hints={q.hints}
                        error={error}
                        onDictate={(text) => appendDictation(id, text)}
                        registration={register(id, {
                          validate: (v) =>
                            (typeof v === "string" && v.trim().length > 0) || String(q.validation.required),
                          maxLength: { value: 2000, message: "Please keep this under 2,000 characters." },
                        })}
                      />
                    )}
                    {error && (
                      <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-destructive">
                        {error}
                      </p>
                    )}
                    {q.type === "select-tags" && !error && q.validation.message && (
                      <p className="mt-2 text-sm text-muted-foreground">{q.validation.message}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </Card>

          <JourneyActions aboveNav={!isGuest}>
            <Button
              variant="ghost"
              onClick={onBack}
              disabled={step === 1}
              leftIcon={<ArrowLeft className="size-4" aria-hidden="true" />}
            >
              Back
            </Button>
            <AutosaveStatus state={autosave} className="ml-auto hidden sm:block" />
            <Button
              type="submit"
              size="lg"
              isLoading={isSaving}
              loadingText="Saving…"
              rightIcon={<ArrowRight className="size-4" aria-hidden="true" />}
            >
              {section.button || `Continue to part ${step + 1}`}
            </Button>
          </JourneyActions>
        </form>
      </div>
    </div>
  );
}
