"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Compass, Palette, RotateCw, Sprout } from "lucide-react";
import { VerificationBanner, VerificationButton } from "@/components/auth/EmailVerification";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Skeleton } from "@/components/ui/Skeleton";
import IkigaiDiagram from "@/components/ikigai/IkigaiDiagram";
import ScoreBars from "@/components/ikigai/ScoreBars";
import { IKIGAI_CIRCLES } from "@/constants/ikigai";
import { generateIkigaiReport } from "@/lib/generateReport";
import { useAuthStore, useIkigaiStore } from "@/zustand";
import MyPurpose from "./MyPurpose";
import { hasCurrentReport } from "@/utils/journey";
import { toQuestionSections } from "@/utils/promptUtils";
import ExperimentCard from "./ExperimentCard";
import JourneyProgress from "./JourneyProgress";

const circleById = Object.fromEntries(IKIGAI_CIRCLES.map((c) => [c.id, c]));

function ReportSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Writing your report">
      <Skeleton className="h-5 w-full" />
      <Skeleton className="h-5 w-4/5" />
      <Skeleton className="h-28 rounded-2xl" />
    </div>
  );
}

export default function ReportStep(): React.ReactElement {
  const verified = useAuthStore((s) => s.authEmailVerified);
  const ikigai = useIkigaiStore((s) => s.ikigaiData);
  const updateIkigai = useIkigaiStore((s) => s.updateIkigai);
  const selected = ikigai.ikigaiSelected;
  const report = hasCurrentReport(ikigai) ? ikigai.ikigaiReport : null;

  const [isWriting, setIsWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoStarted = useRef(false);

  const write = useCallback(async () => {
    if (!selected) return;
    setIsWriting(true);
    setError(null);
    try {
      const result = await generateIkigaiReport(toQuestionSections(ikigai.answers), selected.ikigai);
      if (result.error) setError(result.error);
      else if (!(await updateIkigai({ ikigaiReport: result.report }))) {
        setError("We couldn’t save your insights. Please check your connection.");
      }
    } catch {
      setError("We couldn't write your report just now. Please try again.");
    } finally {
      setIsWriting(false);
    }
  }, [ikigai.answers, selected, updateIkigai]);

  useEffect(() => {
    if (!verified || autoStarted.current || report || !selected) return;
    autoStarted.current = true;
    void write();
  }, [verified, report, selected, write]);

  if (!selected) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <Eyebrow>One step back</Eyebrow>
        <h1 className="mt-3 font-display text-3xl font-semibold">Choose a statement first</h1>
        <p className="mt-3 text-muted-foreground">Your insights explain the ikigai statement you pick.</p>
        <ButtonLink href="/generate-ikigai" className="mt-8" size="lg">
          See my ideas
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-6 sm:px-8">
      <JourneyProgress current="report" />
      {!report && <VerificationBanner />}

      <div className="mt-7 grid items-center gap-6 md:grid-cols-[1.25fr_1fr] lg:gap-12">
        <MyPurpose ikigai={ikigai} />
        <div className="min-w-0 space-y-5" aria-busy={isWriting}>
          {error && (
            <div role="alert" className="rounded-2xl bg-destructive-soft p-4 text-sm text-destructive">
              <AlertCircle className="mb-2 size-5" aria-hidden="true" />
              <p>{error}</p>
              <Button size="sm" variant="neutral" className="mt-2" onClick={write}>Try again</Button>
            </div>
          )}
          {!report && isWriting ? <ReportSkeleton /> : <ExperimentCard />}
          <div className="flex flex-wrap justify-center gap-1">
            <ButtonLink variant="ghost" size="sm" href="/generate-ikigai">Revisit futures</ButtonLink>
            <ButtonLink variant="ghost" size="sm" href="/generate-ikigai/card">
              <Palette className="size-4" aria-hidden="true" /> Design a card
            </ButtonLink>
          </div>
        </div>
      </div>

      {report && (
        <details className="mt-8 border-t border-border">
          <summary className="cursor-pointer py-5 text-center font-medium text-primary">Explore deeper</summary>
          <div className="space-y-12 animate-fade-in">
            <div className="grid items-center gap-6 md:grid-cols-[1fr_300px]">
              <div>
                <p className="text-lg leading-relaxed">{report.summary}</p>
                <ScoreBars scores={selected} className="mt-6" />
              </div>
              <IkigaiDiagram className="mx-auto w-full max-w-[300px]" words={report.keywords} />
            </div>

            <section aria-labelledby="fit-heading">
              <h2 id="fit-heading" className="font-display text-2xl font-semibold">Why this fits you</h2>
              <ul className="mt-5 grid gap-4 sm:grid-cols-2">
                {report.circles.map((c) => {
                  const meta = circleById[c.circle];
                  return (
                    <li key={c.circle} className="rounded-2xl border border-border bg-card p-5" style={{ borderTopColor: meta?.color, borderTopWidth: 3 }}>
                      <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: meta?.ink }}>
                        {meta?.label}
                      </p>
                      <p className="mt-2">{c.insight}</p>
                      {c.evidence && (
                        <p className="mt-3 border-l-2 pl-3 text-sm italic text-muted-foreground" style={{ borderColor: meta?.color }}>
                          {c.evidence}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section aria-labelledby="edge-heading">
              <Card className="p-6">
                <h2 id="edge-heading" className="flex items-center gap-2 font-display text-xl font-semibold">
                  <Sprout className="size-5 text-success" aria-hidden="true" /> Your growth edge
                </h2>
                <p className="mt-1 text-sm font-medium" style={{ color: circleById[report.growthEdge.circle]?.ink }}>
                  {circleById[report.growthEdge.circle]?.label}
                </p>
                <p className="mt-3">{report.growthEdge.advice}</p>
              </Card>

            </section>

            <section aria-labelledby="paths-heading">
              <h2 id="paths-heading" className="flex items-center gap-2 font-display text-2xl font-semibold">
                <Compass className="size-5 text-primary" aria-hidden="true" /> Paths to explore
              </h2>
              <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {report.paths.map((p) => (
                  <li key={p.title} className="rounded-2xl border border-border bg-card p-5">
                    <p className="font-medium">{p.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{p.why}</p>
                  </li>
                ))}
              </ul>
            </section>

            {verified ? <Button
              variant="ghost"
              size="sm"
              onClick={write}
              isLoading={isWriting}
              loadingText="Rewriting…"
              leftIcon={<RotateCw className="size-4" aria-hidden="true" />}
            >
              Rewrite insights
            </Button> : <VerificationButton>Verify to rewrite insights</VerificationButton>}
          </div>
        </details>
      )}
    </div>
  );
}
