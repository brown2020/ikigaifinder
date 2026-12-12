"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { ArrowLeft, ArrowRight, Check, LockKeyhole, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import PurposeMap from "@/components/ikigai/PurposeMap";
import { IKIGAI_CIRCLES, IKIGAI_INTERSECTIONS, type CircleId } from "@/constants/ikigai";
import { selectIsSaving, useAuthStore, useIkigaiStore, useUIStore } from "@/zustand";
import { cn } from "@/utils/cn";
import { SIGN_UP_PROMPT } from "@/utils/journey";
import { firstOpenPrompt, quickQuestions, starters, toggleStarter, toQuickAnswers, validateQuickAnswer } from "@/utils/quickReflection";
import { trackJourney } from "@/firebase/analytics";
import { type AutosaveState, sameAnswers, useAnswerAutosave } from "@/hooks/use-answer-autosave";
import AnswerField from "./AnswerField";
import AutosaveStatus from "./AutosaveStatus";
import JourneyActions from "./JourneyActions";
import PurposeConnections from "./PurposeConnections";

type FormValues = Record<string, string>;

const invitations = {
  love: "Four questions to map what matters to you and imagine three possible futures.",
  skill: "Think of something a friend thanks you for. It’s easy to overlook a strength when it feels effortless.",
  world: "Start close to home. Whose day would you like to make a little easier, and how?",
  paid: "Your purpose doesn’t have to be your job. Think of a skill that could support the life you want.",
};

/** One question per circle: the shortest path to a first set of ideas. */
export default function QuickQuestionnaire(): React.ReactElement {
  const router = useRouter();
  const stored = useIkigaiStore((s) => s.ikigaiData.answers);
  const updateIkigai = useIkigaiStore((s) => s.updateIkigai);
  const isGuest = !useAuthStore((s) => s.uid);
  const openAuthModal = useUIStore((s) => s.openAuthModal);

  // Autosave updates the store while typing. Keep the opening answers for comparison.
  const [{ answersAtOpen, items, defaults }] = useState(() => {
    const items = quickQuestions(stored);
    const defaults = Object.fromEntries(items.map(({ question }) => [question.id, (question.answer ?? []).join("\n")]));
    return { answersAtOpen: stored, items, defaults };
  });
  const [step, setStep] = useState(() => firstOpenPrompt(Object.values(defaults)));
  const [connection, setConnection] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);
  const mapped = useRef(false);
  const { control, register, handleSubmit, getValues, setValue, watch, formState: { errors } } = useForm<FormValues>({
    defaultValues: defaults,
    mode: "onTouched",
  });
  const { state: autosave, base: answerBase } = useAnswerAutosave(watch, getValues, toQuickAnswers);
  const values = useWatch({ control });
  const answers = Object.fromEntries(items.map(({ circle, question }) => [circle.id, values[question.id]?.trim()]));
  const current = items[step];
  const id = current ? String(current.question.id) : "";
  const error = errors[id]?.message;
  const firstOpen = firstOpenPrompt(items.map(({ question }) => values[question.id] ?? ""));
  const complete = firstOpen === items.length;

  const goTo = (index: number) => {
    setStep(index);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  };

  const edit = (circleId: CircleId) => goTo(items.findIndex(({ circle }) => circle.id === circleId));

  const markStarted = () => {
    if (started.current) return;
    started.current = true;
    void trackJourney("reflection_started");
  };

  const changeAnswer = (text: string) => {
    markStarted();
    setValue(id, text, { shouldDirty: true, shouldValidate: true });
  };

  const onSubmit = async (values: FormValues) => {
    if (current) {
      if (complete && !mapped.current) {
        mapped.current = true;
        void trackJourney("map_completed");
      }
      goTo(complete || step === items.length - 1 ? firstOpen : step + 1);
      return;
    }

    const answers = toQuickAnswers(values, stored);
    const changed = !sameAnswers(answers, answersAtOpen);

    if (changed && !(await updateIkigai({ answers, ikigaiOptions: [] }, { base: answerBase() }))) {
      toast.error("We couldn't save your answers. Check your connection and try again.");
      return;
    }
    void trackJourney("results_requested");
    if (isGuest) openAuthModal("/generate-ikigai", SIGN_UP_PROMPT);
    else router.push("/generate-ikigai");
  };

  return (
    <form
      onInput={markStarted}
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      noValidate
      className="mx-auto grid w-full max-w-xl grow content-center px-5 py-6 max-sm:[body:has(.consent-banner)_&]:pb-48 sm:px-8 sm:py-12 md:max-w-6xl md:grid-cols-2 md:gap-x-10 lg:gap-x-20"
    >
      <div className="min-w-0 md:self-end">
        <ReflectionProgress step={step} answers={answers} />
        <h1 ref={heading} tabIndex={-1} className="mt-4 text-balance font-display text-4xl font-semibold leading-[1.05] tracking-tight outline-none sm:text-5xl lg:text-6xl">
          {current ? <label htmlFor={id}>{step === 0 ? <>When do you feel <em className="font-normal text-primary">most alive?</em></> : current.question.label}</label> : "Your purpose map"}
        </h1>
        {current && <p className="mt-3 text-muted-foreground lg:text-lg">{invitations[current.circle.id]}</p>}
      </div>

      <div className={cn(
        "my-4 flex flex-col items-center md:col-start-2 md:row-span-2 md:row-start-1 md:my-0 md:self-center",
        current && "max-md:[@media(max-height:740px)]:order-last"
      )}>
        <PurposeMap
          answers={answers}
          highlight={current ? [current.circle.id] : IKIGAI_INTERSECTIONS[connection].between}
          onEdit={current ? undefined : edit}
          className={current ? "max-w-[clamp(180px,23svh,240px)] md:max-w-none" : "max-w-[320px] md:max-w-none"}
        />
        <p className="mt-3 hidden text-center text-sm text-muted-foreground md:block">
          {current ? "Your purpose map grows with each answer." : "Select any circle to edit your words."}
        </p>
      </div>

      <div className="min-w-0 md:col-start-1 md:self-start">
        {current ? (
          <div className="mt-4 flex flex-col gap-3 md:mt-6">
            <AnswerField
              key={id}
              id={id}
              className="[&_textarea]:text-base"
              placeholder={current.question.placeholder}
              hints={current.question.hints}
              error={error}
              onDictate={(text) => changeAnswer([getValues(id).trim(), text].filter(Boolean).join("\n"))}
              registration={register(id, { validate: validateQuickAnswer })}
            />
            {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
            <AnswerStarters
              circle={current.circle.id}
              answer={values[id]}
              onToggle={(text) => changeAnswer(toggleStarter(getValues(id), text))}
            />
          </div>
        ) : (
          <PurposeConnections answers={answers} selected={connection} onSelect={setConnection} onEdit={edit} />
        )}

        <QuickActions
          isGuest={isGuest}
          onBack={step > 0 ? () => goTo(step - 1) : undefined}
          reviewing={!current}
          complete={complete}
        />
        <ReflectionFooter step={step} isGuest={isGuest} autosave={autosave} />
      </div>
    </form>
  );
}

function ReflectionFooter({ step, isGuest, autosave }: { step: number; isGuest: boolean; autosave: AutosaveState }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      {isGuest && (
        <p className="flex items-center gap-1.5">
          <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
          {step < IKIGAI_CIRCLES.length ? "Your answers stay on this device until you sign in." : "Sign in for free to see your three AI-generated futures."}
        </p>
      )}
      <AutosaveStatus state={autosave} />
      {step > 0 && (
        <Link href="/ikigai-finder" className="mt-2 w-full text-sm underline underline-offset-4 hover:text-foreground">
          Go deeper with the full reflection
        </Link>
      )}
    </div>
  );
}

function AnswerStarters({ circle, answer = "", onToggle }: {
  circle: CircleId;
  answer?: string;
  onToggle: (text: string) => void;
}) {
  const lines = new Set(answer.split("\n").map((line) => line.trim()));
  return (
    <div role="group" aria-label="Choose any that fit or write your own answer" className="flex flex-wrap gap-2">
      {starters[circle].map((text) => {
        const pressed = lines.has(text);
        const Icon = pressed ? Check : Plus;
        return (
          <button
            key={text}
            type="button"
            aria-pressed={pressed}
            onClick={() => onToggle(text)}
            className={cn(
              "inline-flex min-h-10 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-ring lg:px-3 lg:text-sm",
              pressed ? "border-primary bg-primary-soft text-primary-hover" : "border-border bg-card hover:border-primary"
            )}
          >
            <Icon className="size-3.5 text-primary" aria-hidden="true" /> {text}
          </button>
        );
      })}
    </div>
  );
}

function ReflectionProgress({ step, answers }: { step: number; answers: Partial<Record<CircleId, string>> }) {
  const current = IKIGAI_CIRCLES[step];
  if (!current) return <Eyebrow>In your own words</Eyebrow>;
  return (
    <div className="flex items-center justify-between gap-2">
      <Eyebrow className="max-xs:tracking-normal" style={{ color: current.ink }}>
        {step === 0 ? "Find your ikigai" : current.label} · {step + 1} of {IKIGAI_CIRCLES.length}
      </Eyebrow>
      <div className="flex gap-1.5" aria-hidden="true">
        {IKIGAI_CIRCLES.map(({ id, color }, index) => (
          <span
            key={id}
            className="h-1.5 w-4 rounded-full bg-border lg:w-7"
            style={{ backgroundColor: answers[id] || index === step ? color : undefined }}
          />
        ))}
      </div>
    </div>
  );
}

function QuickActions({ isGuest, onBack, reviewing, complete }: {
  isGuest: boolean;
  onBack?: () => void;
  reviewing: boolean;
  complete: boolean;
}) {
  const isSaving = useIkigaiStore(selectIsSaving);
  const actions = (
    <>
      {onBack ? (
        <Button variant="ghost" className="max-xs:px-2" onClick={onBack} leftIcon={<ArrowLeft className="size-4" aria-hidden="true" />}>
          Back
        </Button>
      ) : (
        <Link href="/ikigai-finder?step=1" className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Full reflection
        </Link>
      )}
      <Button type="submit" size="lg" isLoading={isSaving} loadingText="Saving…" rightIcon={<ArrowRight className="size-4" aria-hidden="true" />}>
        {reviewing ? "See my futures" : complete ? "See my map" : "Continue"}
      </Button>
    </>
  );
  return reviewing
    ? <div className="mt-6 flex items-center justify-between">{actions}</div>
    : (
      <JourneyActions aboveNav={!isGuest} className="max-sm:[body:has(.consent-banner)_&]:fixed max-sm:[body:has(.consent-banner)_&]:inset-x-5">
        {actions}
      </JourneyActions>
    );
}
