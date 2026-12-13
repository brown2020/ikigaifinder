"use client";

import SafeImage from "@/components/ui/SafeImage";
import { ArrowRight, Lightbulb, Palette, RefreshCcw, Sparkles } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { VerificationBanner } from "@/components/auth/EmailVerification";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Skeleton } from "@/components/ui/Skeleton";
import IkigaiDiagram from "@/components/ikigai/IkigaiDiagram";
import MyPurpose from "@/components/journey/MyPurpose";
import JourneyProgress from "@/components/journey/JourneyProgress";
import SharePanel from "@/components/share/SharePanel";
import AskFriends from "@/components/share/AskFriends";
import CardFormatDownloads from "@/components/share/CardFormatDownloads";
import CheckInCard from "@/components/journey/CheckInCard";
import ExperimentCard from "@/components/journey/ExperimentCard";
import { CIRCLE_BY_STEP, type CircleId } from "@/constants/ikigai";
import { useAuthStore, useIkigaiStore, useProfileStore } from "@/zustand";
import { usablePersonName } from "@/utils/personName";
import { displayStatement, FUTURES_PER_RUN, normalizeStatement } from "@/utils/ikigaiList";
import { canGenerate, hasCurrentReport, isSectionStarted, resumeHref } from "@/utils/journey";
import type { Ikigai, IkigaiSummary } from "@/types";

interface DashboardPageProps {
  userId: string;
  initial: IkigaiSummary;
  admin?: boolean;
}

const CARD_ACTIONS = [
  { href: "/generate-ikigai/report", label: "My purpose & insights", icon: Lightbulb },
  { href: "/generate-ikigai/card", label: "Design my card", icon: Palette },
  { href: "/generate-ikigai", label: "Explore ideas", icon: Sparkles },
  { href: "/ikigai-finder?step=1", label: "Revisit answers", icon: RefreshCcw },
];

function Greeting() {
  const firstName = useProfileStore((s) => s.profile.firstName);
  return <Eyebrow>{firstName ? `Welcome back, ${firstName}` : "Welcome back"}</Eyebrow>;
}

export default function DashboardPage({ userId, initial, admin }: DashboardPageProps): React.ReactElement {
  const uid = useAuthStore((s) => s.uid);
  const ikigai = useIkigaiStore((s) => s.ikigaiData);
  const status = useIkigaiStore((s) => s.status);
  const retry = useIkigaiStore((s) => s.fetchIkigai);
  if (status !== "ready") {
    if (status === "error") {
      return (
        <div className="mx-auto w-full max-w-6xl px-5 py-8">
          <VerificationBanner />
          <button className="mb-6 text-primary" onClick={retry}>Couldn’t load your progress. Retry</button>
          {initial.coverImage && <CardDashboard userId={userId} initial={initial} coverImage={initial.coverImage} ikigai={null} />}
        </div>
      );
    }
    return <DashboardSkeleton />;
  }
  return (
    <>
      <VerificationBanner />
      {admin && uid === userId && (
        <div className="mx-auto w-full max-w-6xl px-5 pt-4 text-right sm:px-8">
          <ButtonLink href="/admin" variant="neutral" size="sm" prefetch={false}>Admin</ButtonLink>
        </div>
      )}
      <LoadedDashboard userId={userId} initial={initial} ikigai={ikigai} />
    </>
  );
}

function LoadedDashboard({ userId, initial, ikigai }: DashboardPageProps & { ikigai: Ikigai }) {
  const selected = ikigai.ikigaiSelected;
  const coverImage = ikigai.ikigaiCoverImage || initial.coverImage;
  const hasStep = selected && (hasCurrentReport(ikigai) || ikigai.ikigaiExperiment?.statement === selected.ikigai);
  if (!hasStep && !coverImage) return <JourneyStage ikigai={ikigai} />;

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-12 pt-6 sm:px-8">
      {selected && (
        <>
          {hasStep && <JourneyProgress current="live" />}
          <div className="mt-7 grid items-center gap-8 md:grid-cols-[1fr_1.15fr] lg:gap-14">
            <div className="min-w-0">
              <Greeting />
              {hasStep ? <ExperimentCard className="mt-4" /> : (
                <div className="mt-4">
                  <ButtonLink href="/generate-ikigai/report">Find my next step</ButtonLink>
                </div>
              )}
              <Friends ikigai={ikigai} />
              {coverImage && <StaleCardNotice selected={selected.ikigai} cardStatement={ikigai.ikigaiCardStatement} />}
            </div>
            <MyPurpose ikigai={ikigai} />
          </div>
          <details className="mt-8 border-t border-border">
            <summary className="cursor-pointer py-4 font-medium text-primary">Explore deeper · insights, cards & history</summary>
            <CardActions />
            <CheckInCard ikigai={ikigai} className="mt-6 p-6" />
          </details>
        </>
      )}
      {coverImage && (
        <section className="mt-4 border-t border-border pt-6">
          <h2 className="mb-5 font-display text-2xl font-semibold">My card &amp; publishing</h2>
          <CardDashboard userId={userId} initial={initial} coverImage={coverImage} ikigai={ikigai} />
        </section>
      )}
    </div>
  );
}

function CardDashboard({ userId, initial, coverImage, ikigai }: DashboardPageProps & { coverImage: string; ikigai: Ikigai | null }) {
  const selected = ikigai?.ikigaiSelected;
  const statement = ikigai?.ikigaiCardStatement || initial.statement;
  const cardName = usablePersonName(ikigai?.ikigaiCardName);

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
      <div className="relative aspect-square w-full self-start overflow-hidden rounded-2xl bg-muted shadow-sm">
        <SafeImage src={coverImage} alt={statement ? `Ikigai card: ${statement}` : "My ikigai card"} fill sizes="(max-width: 1024px) 100vw, 600px" className="object-cover" />
      </div>
      <div>
        {!selected && <h1 className="mb-4 font-display text-2xl font-semibold">{statement ?? "Your ikigai"}</h1>}
        <SharePanel userId={userId} coverImage={coverImage} initialSharable={initial.sharable} />
        {selected && (
          <div className="mt-4">
            <p className="text-sm font-medium">More sizes</p>
            <CardFormatDownloads className="mt-2" statement={selected.ikigai} name={cardName} imageUrl={ikigai.ikigaiImage || undefined} />
          </div>
        )}
        {!selected && <CardActions />}
      </div>
    </div>
  );
}

function StaleCardNotice({ selected, cardStatement }: { selected: string; cardStatement?: string }) {
  if (!cardStatement || normalizeStatement(selected) === normalizeStatement(cardStatement)) return null;
  return (
    <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-strong bg-primary-soft p-4 text-sm">
      <p>Your card still shows your earlier statement, and so does your public page.</p>
      <ButtonLink href="/generate-ikigai/card" size="sm">
        <Palette className="size-4" aria-hidden="true" /> Update card
      </ButtonLink>
    </div>
  );
}

function Friends({ ikigai }: { ikigai: Ikigai }) {
  return (
    <div className="mt-4">
      <AskFriends ideas={ikigai.ikigaiOptions.slice(0, FUTURES_PER_RUN)} selected={ikigai.ikigaiSelected} dashboard />
    </div>
  );
}

function CardActions() {
  return (
    <div className="mt-8 flex flex-wrap gap-2">
      {CARD_ACTIONS.map((action) => (
        <ButtonLink key={action.href} href={action.href} variant="neutral" size="sm">
          <action.icon className="size-4" aria-hidden="true" /> {action.label}
        </ButtonLink>
      ))}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-16" role="status" aria-label="Loading">
      <Skeleton className="h-3 w-32" />
      <Skeleton className="mt-4 h-10 w-3/4" />
      <Skeleton className="mt-8 h-48 w-full rounded-2xl" />
    </div>
  );
}

/** The next step for someone who has not made a card yet. */
function journeyStage(ikigai: Ikigai, doneCount: number) {
  if (!ikigai.answers.some(isSectionStarted)) {
    return { title: "Let's find your ikigai", body: "Start with four quick questions, one for each circle: what you love, what you're good at, what the world needs, and what you can be paid for. Your first ideas take about two minutes.", cta: "Begin" };
  }
  if (!canGenerate(ikigai.answers)) {
    return { title: "Pick up where you left off", body: `You've completed ${doneCount} of 4 parts. Your answers are saved as you go.`, cta: "Continue" };
  }
  if (!ikigai.ikigaiSelected) {
    return { title: "Your ideas are ready to explore", body: "Your answers are complete. Choose the ikigai statement that sounds most like you.", cta: "See my ideas" };
  }
  return { title: "Make it yours", body: "See the gift you bring to this future and choose a small way to try it.", cta: "See my purpose" };
}

function JourneyStage({ ikigai }: { ikigai: Ikigai }) {
  const active: Partial<Record<CircleId, boolean>> = {};
  ikigai.answers.forEach((step) => {
    const circle = CIRCLE_BY_STEP[step.id as keyof typeof CIRCLE_BY_STEP];
    if (circle) active[circle.id] = isSectionStarted(step);
  });
  const stage = journeyStage(ikigai, Object.values(active).filter(Boolean).length);

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
      <Card className="grid items-center gap-8 overflow-hidden p-6 sm:p-10 md:grid-cols-[1fr_280px]">
        <div>
          <Greeting />
          <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">{stage.title}</h1>
          <p className="mt-4 text-lg text-muted-foreground">{stage.body}</p>
          {ikigai.ikigaiSelected && (
            <blockquote className="mt-6 border-l-2 border-primary pl-4 font-display text-lg">
              {displayStatement(ikigai.ikigaiSelected.ikigai)}
            </blockquote>
          )}
          <ButtonLink href={resumeHref(ikigai)} size="lg" className="mt-8">
            {stage.cta} <ArrowRight className="size-4" aria-hidden="true" />
          </ButtonLink>
          <Friends ikigai={ikigai} />
        </div>
        <IkigaiDiagram className="mx-auto max-w-[260px]" active={active} centerActive={Boolean(ikigai.ikigaiSelected)} showLabels />
      </Card>
    </div>
  );
}
