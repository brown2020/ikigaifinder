"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Blend, Eraser, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { VerificationButton, VerificationDialog, VerificationScreen } from "@/components/auth/EmailVerification";
import AskFriends from "@/components/share/AskFriends";
import SocialPortrait from "@/components/share/SocialPortrait";
import { purposePortraits } from "@/utils/portraits";
import { trackJourney } from "@/firebase/analytics";
import { IKIGAI_CIRCLES } from "@/constants/ikigai";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Input";
import { useIkigaiGenerator } from "@/hooks/use-ikigai-generator";
import type { FutureRefinement } from "@/lib/validation";
import { selectIsSaving, useAuthStore, useIkigaiStore } from "@/zustand";
import { displayStatement, FUTURES_PER_RUN, IDEA_LIMIT, isSameStatement, recentIdeas, SHORTLIST_LIMIT } from "@/utils/ikigaiList";
import { REFINE_PRESETS } from "@/constants/questions";
import { firstIncompleteSection, firstUnstartedSection, isSectionStarted } from "@/utils/journey";
import { cn } from "@/utils/cn";
import type { Ikigai, IkigaiData, QuestionStep } from "@/types";
import JourneyProgress from "./JourneyProgress";
import ShortlistCompare from "./ShortlistCompare";
import StatementCard from "./StatementCard";

type Steer = (steer: string) => void;
type IdeaRequest = { guidance: string; refinement?: FutureRefinement };

const cardGrid = "mx-auto grid max-w-xl gap-5 lg:max-w-none lg:grid-cols-3";

function StatementSkeleton() {
  return (
    <li className="overflow-hidden rounded-3xl border border-border bg-card" aria-hidden="true">
      <Skeleton className="h-28 w-full" />
      <div className="space-y-4 p-6">
        <Skeleton className="h-7 w-3/5" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-12 w-5/6" />
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
    </li>
  );
}

/** Owns the idea list, streaming batches into it newest-first and remembering where the latest batch ends. */
function useIdeaList(
  ikigai: Ikigai,
  selected: IkigaiData | null,
  shortlist: IkigaiData[],
  listRef: React.RefObject<HTMLElement | null>
) {
  const updateIkigai = useIkigaiStore((s) => s.updateIkigai);
  const { answers } = ikigai;
  const [options, setOptions] = useState(ikigai.ikigaiOptions);
  const [guidance, setGuidance] = useState(ikigai.ikigaiGuidance);
  const [batch, setBatch] = useState<{ previousCount: number; request: IdeaRequest } | null>(null);
  const { generate, isGenerating, error, clearError } = useIkigaiGenerator(setOptions);
  const autoStarted = useRef(false);
  const verified = useAuthStore((s) => s.authEmailVerified);
  const [pending, setPending] = useState<IdeaRequest | null>(null);

  const run = useCallback(
    async (current: IkigaiData[], request: IdeaRequest) => {
      if (!verified) {
        setPending(request);
        return;
      }
      setBatch({ previousCount: current.length, request });
      const list = listRef.current;
      if (current.length > 0 && list && list.getBoundingClientRect().top < 0) {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        list.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      }
      const result = await generate({ answers, current, ...request });
      if (!result) return;
      const added = result.length - current.length;
      if (added > 0) void trackJourney("futures_revealed");
      const recent = recentIdeas(result, selected, shortlist, request.refinement?.statement);
      // Once the list is full its length no longer tells us how many cards just arrived.
      setBatch({ previousCount: recent.length - added, request });
      setOptions(recent);
      // A card note or preset should never replace the person's saved general guidance.
      const saved = await updateIkigai({ ikigaiOptions: recent, ikigaiGuidance: guidance });
      if (!saved) toast.error("These ideas are visible here, but we couldn’t save them to your account.");
    },
    [verified, generate, answers, updateIkigai, listRef, guidance, selected, shortlist]
  );

  useEffect(() => {
    if (!verified) return;
    if (pending) {
      autoStarted.current = true;
      setPending(null);
      void run(options, pending);
      return;
    }
    if (autoStarted.current || options.length > 0) return;
    autoStarted.current = true;
    void run([], { guidance });
  }, [verified, pending, options, guidance, run]);

  const explore = (text = guidance) => void run(options, { guidance: text });
  const refine = (item: IkigaiData, note: string) => {
    const { title, why, moment } = item.future ?? {};
    // A shortlisted future may no longer be in the main list after an answer change.
    const current = options.some((o) => isSameStatement(o, item)) ? options : [...options, item];
    setOptions(current);
    void run(current, {
      guidance: "",
      refinement: { statement: displayStatement(item.ikigai), title, why, moment, note },
    });
  };
  const retry = () => {
    if (batch) void run(options, batch.request);
  };

  const keepOnly = async (kept: IkigaiData[]) => {
    if (!(await updateIkigai({ ikigaiOptions: kept }))) {
      toast.error("We couldn’t clear your ideas. Please try again.");
      return;
    }
    setOptions(kept);
    setBatch(null);
    clearError();
  };

  const freshCount = batch ? Math.max(0, options.length - batch.previousCount) : 0;
  return {
    verifying: !verified && !!pending, cancelPending: () => setPending(null),
    options, setOptions, guidance, setGuidance, isGenerating, error, clearError,
    explore, refine, retry, keepOnly, freshCount, refinement: batch?.request.refinement,
  };
}

export default function IdeasStep(): React.ReactElement {
  const uid = useAuthStore((s) => s.uid);
  const verified = useAuthStore((s) => s.authEmailVerified);
  const ikigai = useIkigaiStore((s) => s.ikigaiData);
  const missingSection = firstUnstartedSection(ikigai.answers);
  if (missingSection) return <MissingAnswers answers={ikigai.answers} section={missingSection} />;
  if (!verified && !ikigai.ikigaiOptions.length && !ikigai.ikigaiShortlist?.length) return <VerificationScreen />;
  return <IdeasWorkspace key={uid} ikigai={ikigai} />;
}

function IdeasWorkspace({ ikigai }: { ikigai: Ikigai }) {
  const router = useRouter();
  const updateIkigai = useIkigaiStore((s) => s.updateIkigai);
  const isSaving = useIkigaiStore(selectIsSaving);
  const listRef = useRef<HTMLElement>(null);
  const [selected, setSelected] = useState<IkigaiData | null>(() =>
    ikigai.ikigaiOptions.find((item) => isSameStatement(item, ikigai.ikigaiSelected)) ?? null
  );
  const [shortlist, setShortlist] = useState<IkigaiData[]>(ikigai.ikigaiShortlist ?? []);
  const ideas = useIdeaList(ikigai, selected, shortlist, listRef);
  const [view, setView] = useState<"all" | "shortlist">("all");

  const isShortlisted = (item: IkigaiData) => shortlist.some((o) => isSameStatement(o, item));

  const handleEdit = (item: IkigaiData, text: string) => {
    const edited = { ...item, ikigai: text };
    if ([...ideas.options, ...shortlist].some((other) =>
      !isSameStatement(other, item) && isSameStatement(other, edited)
    )) {
      toast.error("You already have that statement. Choose it or try different wording.");
      return false;
    }
    ideas.setOptions((list) => list.map((o) => (isSameStatement(o, item) ? edited : o)));
    setShortlist((list) => list.map((o) => (isSameStatement(o, item) ? edited : o)));
    setSelected(edited);
    return true;
  };

  const toggleShortlist = async (item: IkigaiData) => {
    const remove = isShortlisted(item);
    if (!remove && shortlist.length >= SHORTLIST_LIMIT) {
      return toast.error(`Your shortlist holds ${SHORTLIST_LIMIT} ideas. Unstar one to add another.`);
    }
    const next = remove ? shortlist.filter((o) => !isSameStatement(o, item)) : [...shortlist, item];
    if (!(await updateIkigai({ ikigaiShortlist: next }))) {
      return toast.error("We couldn’t update your shortlist. Please try again.");
    }
    setShortlist(next);
    if (next.length === 0) setView("all");
  };

  const explore = (guidance?: string) => {
    setView("all");
    ideas.explore(guidance);
  };
  const blendShortlist = () =>
    explore(`Blend the strongest parts of these statements I shortlisted into new ones:\n${shortlist.map((o) => `- ${displayStatement(o.ikigai)}`).join("\n")}`);

  const kept = ideas.options.filter((o) => isShortlisted(o) || isSameStatement(o, selected));
  const clearIdeas = () => {
    if (window.confirm("Clear these ideas? Your shortlist and current choice stay.")) ideas.keepOnly(kept);
  };

  const handleContinue = async () => {
    if (!selected) return;
    const ok = await updateIkigai({
      ikigaiSelected: selected,
      ikigaiGuidance: ideas.guidance,
      ...editedIdeas(ikigai, ideas.options, selected, shortlist),
      ...selectionHistory(ikigai, selected),
    });
    if (!ok) return toast.error("We couldn't save your choice. Please try again.");
    void trackJourney("purpose_chosen");
    router.push("/generate-ikigai/report");
  };

  const card = (item: IkigaiData, index: number) => (
    <StatementCard
      key={item.ikigai}
      item={item}
      index={index}
      selected={isSameStatement(item, selected)}
      onSelect={() => setSelected(item)}
      onDeselect={() => setSelected(null)}
      onEdit={(text) => handleEdit(item, text)}
      onRefine={(note) => {
        setView("all");
        ideas.refine(item, note);
      }}
      onMoreLikeThis={view === "shortlist" ? undefined : () => explore(`Write close variations of this statement, keeping its core idea but changing the audience, format, or scale: "${displayStatement(item.ikigai)}"`)}
      busy={ideas.isGenerating || isSaving}
      shortlisted={isShortlisted(item)}
      onToggleShortlist={() => toggleShortlist(item)}
    />
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-40 pt-6 sm:px-8 sm:pb-32">
      <JourneyProgress current="ideas" />
      {ideas.verifying && <VerificationDialog onClose={ideas.cancelPending} />}

      <section ref={listRef} aria-labelledby="futures-heading" className="scroll-mt-24">
        <FuturesHeader ideas={ideas} view={view} onExplore={() => explore()} />

        <div aria-busy={ideas.isGenerating}>
          {ideas.error && (
            <GenerationError
              message={ideas.error}
              onRetry={() => { setView("all"); ideas.retry(); }}
              onDismiss={ideas.clearError}
            />
          )}
          {shortlist.length > 0 && (
            <ViewToggle
              view={view}
              onView={setView}
              counts={{ all: ideas.options.length, shortlist: shortlist.length }}
              onBlend={shortlist.length > 1 ? blendShortlist : undefined}
              busy={ideas.isGenerating || isSaving}
            />
          )}
          {view === "shortlist" ? (
            <ShortlistView items={shortlist} renderCard={card} />
          ) : (
            <FuturesGrid ideas={ideas} selected={selected} renderCard={card} />
          )}
        </div>
        <p className="sr-only" aria-live="polite">
          {liveStatus(ideas.isGenerating, ideas.freshCount, ideas.options.length)}
        </p>
      </section>

      <details className="mx-auto mt-6 max-w-xl">
        <summary className="cursor-pointer py-3 text-center font-medium text-primary">
          Looking for something different?
        </summary>
        <RefinePanel
          guidance={ideas.guidance}
          onGuidance={ideas.setGuidance}
          onSteer={explore}
          onGenerate={() => explore()}
          busy={ideas.isGenerating || isSaving}
          hasIdeas={ideas.options.length > 0}
          onClear={ideas.options.length > kept.length ? clearIdeas : undefined}
        />
        <SharpenCard section={firstIncompleteSection(ikigai.answers)} />
      </details>

      <div data-bottom-bar="always" className="fixed inset-x-0 bottom-14 z-30 border-t border-border bg-background/95 backdrop-blur sm:bottom-0">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <ButtonLink href="/ikigai-finder/quick" variant="ghost" className="px-2">
            <ArrowLeft className="size-4" aria-hidden="true" /> Answers
          </ButtonLink>
          {selected && <p className="hidden min-w-0 truncate text-sm sm:block">Your choice: {selected.future?.title || displayStatement(selected.ikigai)}</p>}
          <ContinueButton ikigai={ikigai} selected={selected} onClick={handleContinue} generating={ideas.isGenerating} saving={isSaving} />
        </div>
      </div>
    </div>
  );
}

function ContinueButton({ ikigai, selected, onClick, generating, saving }: {
  ikigai: Ikigai; selected: IkigaiData | null; onClick: () => void; generating: boolean; saving: boolean;
}) {
  const verified = useAuthStore((s) => s.authEmailVerified);
  // Legacy public cards display the current choice instead of a frozen statement.
  if (!verified && ikigai.ikigaiSharableUrl && !ikigai.ikigaiCardStatement &&
    selected && selected.ikigai !== ikigai.ikigaiSelected?.ikigai) {
    return <VerificationButton>Verify to update public card</VerificationButton>;
  }
  return (
    <Button size="lg" className="max-xs:px-3 max-xs:text-sm" onClick={onClick}
      disabled={!selected || generating} isLoading={saving} loadingText="Saving…"
      rightIcon={<ArrowRight className="size-4" aria-hidden="true" />}>
      {selected ? "See my purpose" : "Choose a future"}
    </Button>
  );
}

/** Only send lists changed locally (e.g. a manual edit), not stale copies from another tab. */
function editedIdeas(ikigai: Ikigai, options: IkigaiData[], selected: IkigaiData, shortlist: IkigaiData[]) {
  return {
    ...(options !== ikigai.ikigaiOptions && { ikigaiOptions: recentIdeas(options, selected, shortlist) }),
    ...(shortlist !== ikigai.ikigaiShortlist && { ikigaiShortlist: shortlist }),
  };
}

/** Choosing a different statement records when, and moves the previous one into history. */
function selectionHistory(ikigai: Ikigai, selected: IkigaiData) {
  const previous = ikigai.ikigaiSelected;
  if (isSameStatement(previous, selected)) return {};
  const now = new Date().toISOString();
  const history = ikigai.ikigaiHistory ?? [];
  return {
    ikigaiSelectedAt: now,
    ikigaiHistory: previous
      ? [...history, { ...previous, chosenAt: ikigai.ikigaiSelectedAt ?? null, replacedAt: now }].slice(-20)
      : history,
  };
}

function liveStatus(isGenerating: boolean, newCount: number, total: number): string {
  if (isGenerating) return "Generating ideas";
  if (newCount > 0) return `${newCount} new ${newCount === 1 ? "idea" : "ideas"} added at the top. ${total} ideas in total.`;
  return `${total} ideas available`;
}

function MissingAnswers({ answers, section }: { answers: QuestionStep[]; section: number }) {
  const started = answers.some(isSectionStarted);
  return (
    <div className="mx-auto max-w-lg px-5 py-24 text-center">
      <Eyebrow>Almost there</Eyebrow>
      <h1 className="mt-3 font-display text-3xl font-semibold">Finish your answers first</h1>
      <p className="mt-3 text-muted-foreground">
        Your ideas draw on all four circles, so each one needs at least one answer.
      </p>
      <ButtonLink href={started ? `/ikigai-finder?step=${section}` : "/ikigai-finder/quick"} className="mt-8" size="lg">
        {started ? `Continue part ${section}` : "Answer four quick questions"}
      </ButtonLink>
    </div>
  );
}

function GenerationError({ message, onRetry, onDismiss }: { message: string; onRetry: () => void; onDismiss: () => void }) {
  return (
    <div role="alert" className="mb-5 flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive-soft p-4 text-sm">
      <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-medium text-destructive">{message}</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="neutral" onClick={onRetry}>
            Try again
          </Button>
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
      </div>
    </div>
  );
}

function ViewToggle({ view, onView, counts, onBlend, busy }: {
  view: "all" | "shortlist";
  onView: (view: "all" | "shortlist") => void;
  counts: { all: number; shortlist: number };
  onBlend?: () => void;
  busy: boolean;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Which ideas to show">
      {(["all", "shortlist"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => onView(v)}
          className={cn(
            "h-9 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            view === v ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"
          )}
        >
          {v === "all" ? `All ideas (${counts.all})` : `Shortlist (${counts.shortlist})`}
        </button>
      ))}
      {view === "shortlist" && onBlend && (
        <Button size="sm" variant="neutral" className="ml-auto" onClick={onBlend} disabled={busy} leftIcon={<Blend className="size-4" aria-hidden="true" />}>
          Blend these
        </Button>
      )}
    </div>
  );
}

function ShortlistView({ items, renderCard }: { items: IkigaiData[]; renderCard: (item: IkigaiData, index: number) => React.ReactNode }) {
  return (
    <div className="space-y-4">
      <ul className={cardGrid}>{items.map(renderCard)}</ul>
      {items.length > 1 && (
        <details>
          <summary className="cursor-pointer py-3 text-sm font-medium text-primary">Compare estimated scores</summary>
          <ShortlistCompare items={items} />
        </details>
      )}
    </div>
  );
}

function futuresCopy(thread: string | undefined, waiting: boolean, refinement?: FutureRefinement) {
  if (refinement) {
    const source = refinement.title || "your idea";
    return {
      label: waiting ? `Refining ${source}` : `Refined from ${source}`,
      pending: "Working your note into three new futures…",
      hint: "Does one feel closer? You can refine it again or revisit the original in Earlier ideas.",
    };
  }
  return {
    label: waiting ? "Connecting your answers" : thread ? "A thread in your answers" : "Your possible futures",
    pending: "Looking for what draws you in…",
    hint: thread ? "Which one feels like the person you want to become?" : "Pick one to explore. You can change your mind.",
  };
}

function FuturesHeader({ ideas, view, onExplore }: {
  ideas: ReturnType<typeof useIdeaList>;
  view: "all" | "shortlist";
  onExplore: () => void;
}) {
  const first = ideas.options[0];
  const thread = first?.future?.thread;
  const waiting = ideas.isGenerating && !ideas.freshCount;
  const showBatch = view === "all" && (waiting || ideas.freshCount > 0);
  const { label, pending, hint } = futuresCopy(thread, waiting, showBatch ? ideas.refinement : undefined);
  return (
    <header className="mx-auto max-w-3xl py-6 text-center">
      <svg viewBox="0 0 80 80" aria-hidden="true" className="thread-bloom mx-auto mb-2 size-16 overflow-visible">
        {IKIGAI_CIRCLES.map(({ id, color }, i) => (
          <circle key={id} cx={[40, 26, 54, 40][i]} cy={[26, 40, 40, 54][i]} r="22" fill={color} opacity=".6" className="mix-blend-multiply" />
        ))}
      </svg>
      <Eyebrow className="flex items-center justify-center gap-3 wrap-anywhere before:h-px before:w-10 before:bg-paid after:h-px after:w-10 after:bg-paid">
        {label}
      </Eyebrow>
      <h1 id="futures-heading" aria-live="polite" className="mt-3 text-balance font-display text-2xl font-medium leading-tight tracking-tight wrap-anywhere sm:text-3xl">
        {waiting ? pending : <span key={thread} className="block motion-safe:animate-rise">{thread || "Which direction feels like you?"}</span>}
      </h1>
      {!waiting && <p className="mt-4 text-balance text-muted-foreground">{hint}</p>}
      {first && !first.future && !waiting && (
        <Button variant="secondary" className="mt-4" onClick={onExplore}>
          Explore three new futures
        </Button>
      )}
    </header>
  );
}

function FuturesGrid({ ideas, selected, renderCard }: {
  ideas: ReturnType<typeof useIdeaList>;
  selected: IkigaiData | null;
  renderCard: (item: IkigaiData, index: number) => React.ReactNode;
}) {
  const { options, isGenerating, freshCount, error } = ideas;
  if (!options.length && !isGenerating) return error ? null : <EmptyIdeas />;
  const count = isGenerating ? freshCount : freshCount || FUTURES_PER_RUN;
  const current = options.slice(0, count);
  const earlier = options.slice(count);
  return (
    <>
      <ul className={cn(cardGrid, "motion-safe:[&>li:nth-child(2)]:[animation-delay:100ms] motion-safe:[&>li:nth-child(3)]:[animation-delay:200ms]")}>
        {current.map(renderCard)}
        {isGenerating && ["first", "second", "third"].slice(count).map((slot) => <StatementSkeleton key={slot} />)}
      </ul>
      {!isGenerating && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 empty:hidden">
          <AskFriends ideas={current} selected={selected} />
          <SocialPortrait kind="futures" portraits={purposePortraits(current)} />
        </div>
      )}
      {count > 0 && earlier.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer py-3 text-center font-medium text-primary">
            Earlier ideas ({earlier.length})
          </summary>
          <p className="mb-4 text-center text-sm text-muted-foreground">
            We keep up to {IDEA_LIMIT} ideas here. Star the ones you want to keep as you explore.
          </p>
          <ul className={cardGrid}>{earlier.map(renderCard)}</ul>
        </details>
      )}
    </>
  );
}

function EmptyIdeas() {
  return (
    <div className="rounded-2xl border border-dashed border-border-strong p-12 text-center">
      <Sparkles className="mx-auto size-8 text-primary" aria-hidden="true" />
      <p className="mt-3 font-display text-xl">No ideas yet</p>
      <p className="mt-1 text-muted-foreground">Generate a batch to see statements drawn from your answers.</p>
    </div>
  );
}

function RefinePanel({ guidance, onGuidance, onSteer, onGenerate, busy, hasIdeas, onClear }: {
  guidance: string;
  onGuidance: (value: string) => void;
  onSteer: Steer;
  onGenerate: () => void;
  busy: boolean;
  hasIdeas: boolean;
  onClear?: () => void;
}) {
  return (
    <Card className="p-5">
      <p className="text-sm font-medium" id="refine-label">Refine with one tap</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="refine-label">
        {REFINE_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={busy}
            onClick={() => onSteer(preset.guidance)}
            className="h-8 rounded-full border border-border-strong bg-card px-3 text-sm transition-colors hover:border-primary/60 hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div className="my-5 border-t border-border" />
      <Textarea
        id="ikigai-guidance"
        label="Steer the next batch"
        helperText="Optional. For example: more hands-on, focused on education, works remotely."
        placeholder="What should the next ideas lean toward?"
        value={guidance}
        maxLength={500}
        onChange={(e) => onGuidance(e.target.value)}
        className="min-h-20"
      />
      <Button
        variant="secondary"
        fullWidth
        className="mt-4"
        isLoading={busy}
        loadingText="Writing ideas…"
        leftIcon={<Sparkles className="size-4" aria-hidden="true" />}
        onClick={onGenerate}
      >
        {hasIdeas ? "Generate more ideas" : "Generate ideas"}
      </Button>
      {onClear && (
        <Button variant="ghost" size="sm" fullWidth className="mt-2" disabled={busy} onClick={onClear} leftIcon={<Eraser className="size-4" aria-hidden="true" />}>
          Clear ideas
        </Button>
      )}
    </Card>
  );
}

function SharpenCard({ section }: { section: number | null }) {
  if (!section) return null;
  return (
    <Card className="mt-4 p-5">
      <p className="font-medium">Want sharper ideas?</p>
      <p className="mt-1 text-sm text-muted-foreground">
        These come from a few answers. The full reflection adds twelve more questions, and new ideas will draw on everything you write.
      </p>
      <ButtonLink href={`/ikigai-finder?step=${section}`} variant="neutral" size="sm" className="mt-4">
        Go deeper <ArrowRight className="size-4" aria-hidden="true" />
      </ButtonLink>
    </Card>
  );
}
