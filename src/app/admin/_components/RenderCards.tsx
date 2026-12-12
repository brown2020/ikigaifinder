"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button, ButtonLink } from "@/components/ui/Button";
import { fieldClasses } from "@/components/ui/styles";
import type { CardRenderInput } from "@/types";
import type { Preview } from "./renderCard";

type Progress = {
  total: number;
  saved: number;
  current: number;
  previouslyCurrent: number;
  skipped: string[];
  stage: string;
  error?: string;
};

function reason(err: unknown) {
  return err instanceof Error ? err.message : "Render failed";
}

type SingleCardProps = { card: CardRenderInput; onUpdated: () => void; onBusy?: (busy: boolean) => void };

export function SingleCardRender({ card, onUpdated, onBusy }: SingleCardProps) {
  const [preview, setPreview] = useState<Preview>();
  const [phase, setPhase] = useState<"ready" | "rendering" | "saving" | "current">("ready");
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function update() {
    if (active.current || card.isCurrent || phase !== "ready") return;
    const controller = new AbortController();
    active.current = controller;
    onBusy?.(true);
    setPhase(preview ? "saving" : "rendering");
    setError("");
    try {
      const { renderCard, saveRender } = await import("./renderCard");
      let saved = false;
      if (preview) {
        saved = await saveRender(card.uid, preview, controller.signal);
      } else {
        const image = await renderCard(card, controller.signal);
        if (image) {
          setPreview(image);
          setPhase("ready");
          return;
        }
      }
      setPhase("current");
      setPreview(undefined);
      if (!controller.signal.aborted) {
        toast.success(saved ? "Updated this card" : "This card is already current");
        onUpdated();
      }
    } catch (err) {
      setError(reason(err));
      setPhase("ready");
      setPreview(undefined);
    } finally {
      active.current = null;
      onBusy?.(false);
    }
  }

  if (card.isCurrent || phase === "current") return (
    <p role="status" className="flex items-center gap-2 text-sm font-medium text-success">
      <CheckCircle2 className="size-4" aria-hidden="true" />Current format
    </p>
  );
  if (!card.statement) return <p className="text-sm text-muted-foreground">A statement is required to re-render.</p>;
  return (
    <div className="space-y-3">
      {preview && (
        <figure className="max-w-sm">
          <canvas width={1080} height={1080} className="w-full rounded-2xl"
            ref={(canvas) => { canvas?.getContext("2d")?.drawImage(preview.canvas, 0, 0); }} />
          <figcaption className="mt-2 text-sm text-muted-foreground">
            Preview only. {card.published ? "Saving updates the public page immediately." : "This card will stay private."}
          </figcaption>
        </figure>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant={preview ? "primary" : "neutral"} onClick={update} isLoading={phase !== "ready"}
          loadingText={phase === "saving" ? "Saving card…" : "Rendering preview…"}>
          {preview ? "Save this card" : "Re-render card"}
        </Button>
        {preview && <Button variant="ghost" disabled={phase !== "ready"} onClick={() => setPreview(undefined)}>Cancel</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export default function RenderCards({ cards, current }: { cards: CardRenderInput[]; current: number }) {
  const [selectedUid, setSelectedUid] = useState("");
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [progress, setProgress] = useState<Progress>();
  const [confirming, setConfirming] = useState(false);
  const [singleBusy, setSingleBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const stop = useRef(false);
  const queue = cards.filter((card) => !completed.has(card.revision));
  const selected = queue.find((card) => card.uid === selectedUid) ?? queue[0];
  const published = queue.filter((card) => card.published).length;
  const upToDate = current + cards.length - queue.length;

  useEffect(() => () => active.current?.abort(), []);

  async function run() {
    if (!confirming || singleBusy || active.current || !queue.length) return;
    const controller = new AbortController();
    active.current = controller;
    stop.current = false;
    setConfirming(false);
    const finished = new Set(completed);
    let result: Progress = {
      total: queue.length, saved: 0, current: 0, previouslyCurrent: upToDate, skipped: [], stage: "Starting…",
    };
    setProgress(result);
    try {
      const { renderCard, saveRender } = await import("./renderCard");
      // Each capture clones the document. Keep just one clone and upload in flight.
      const processNext = async (index: number): Promise<void> => {
        const card = queue[index];
        if (!card || controller.signal.aborted || stop.current) return;
        const label = `card ${index + 1} of ${queue.length} · ${card.name || "My Ikigai"}`;
        try {
          setProgress({ ...result, stage: `Rendering ${label}` });
          const image = await renderCard(card, controller.signal);
          if (controller.signal.aborted) return;
          if (image) setProgress({ ...result, stage: `Saving ${label}` });
          const saved = image && await saveRender(card.uid, image, controller.signal);
          finished.add(card.revision);
          result = saved ? { ...result, saved: result.saved + 1 } : { ...result, current: result.current + 1 };
        } catch (err) {
          const message = reason(err);
          result = { ...result, skipped: [...result.skipped, `${card.uid}: ${message}`] };
          if (message === "Admin session expired") stop.current = true;
        }
        return processNext(index + 1);
      };
      await processNext(0);
    } catch {
      result = { ...result, error: "Couldn’t load the renderer. Refresh the page and try again." };
    } finally {
      active.current = null;
      setCompleted(finished);
      setProgress({ ...result, stage: "" });
    }
  }

  if (progress) return (
    <RunStatus progress={progress} stop={() => { stop.current = true; }} reset={() => setProgress(undefined)} />
  );
  if (!selected) return <p role="status">All {upToDate} saved cards use the current format. Nothing to re-render.</p>;
  return (
    <div className="space-y-5">
      <p role="status" className="font-medium">{queue.length} remaining · {upToDate} already current</p>
      <p>Use the latest layout with the saved statement and artwork. Cards without a public name say “My Ikigai”. No new AI images are generated.</p>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <fieldset disabled={confirming} className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-5 disabled:opacity-60">
          <h2 className="font-display text-xl font-semibold">One card</h2>
          <label className="block text-sm font-medium">
            Choose a card to preview
            <select className={`${fieldClasses} mt-2 h-11`} value={selected.uid} disabled={singleBusy}
              onChange={(event) => setSelectedUid(event.target.value)}>
              {queue.map((card) => (
                <option key={card.uid} value={card.uid}>{card.name || "My Ikigai"} · {card.published ? "Published" : "Private"} · {card.uid}</option>
              ))}
            </select>
          </label>
          <SingleCardRender key={selected.revision} card={selected} onBusy={setSingleBusy}
            onUpdated={() => setCompleted((prior) => new Set(prior).add(selected.revision))} />
        </fieldset>
        <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-display text-xl font-semibold">All remaining cards</h2>
          <p>{published} published · {queue.length - published} private. Includes every page, regardless of filters. Cards in the current format are skipped.</p>
          <p className="text-sm text-muted-foreground">Cards are saved one at a time. Original images, publication settings and gallery selections are kept.</p>
          {confirming ? (
            <div className="space-y-3">
              <p role="alert">Update {queue.length} cards now? Published pages will change immediately. Keep this tab open until the run finishes.</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={run}>Start updates</Button>
                <Button variant="neutral" onClick={() => setConfirming(false)}>Cancel</Button>
              </div>
            </div>
          ) : <Button disabled={singleBusy} className="whitespace-normal" onClick={() => setConfirming(true)}>Re-render all remaining cards</Button>}
        </section>
      </div>
    </div>
  );
}

function RunStatus({ progress, stop, reset }: { progress: Progress; stop: () => void; reset: () => void }) {
  const [stopping, setStopping] = useState(false);
  const { saved, skipped, total, current, stage } = progress;
  const done = saved + skipped.length + current;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { panel.current?.scrollIntoView({ block: "nearest" }); }, []);
  return (
    <div ref={panel} className="max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
      <p role="status" className="flex items-center gap-3 font-semibold wrap-anywhere">
        {stage && <Loader2 className="size-6 shrink-0 animate-spin text-primary" aria-hidden="true" />}
        {stage || (done < total ? "Stopped" : "Finished")}
      </p>
      <div role="progressbar" aria-label="Cards processed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}
        className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary motion-safe:transition-[width]" style={{ width: `${100 * done / total}%` }} />
      </div>
      <p>{saved} saved · {progress.previouslyCurrent + current} already current · {skipped.length} skipped or unconfirmed · {total - done} left to check</p>
      {progress.error && <p role="alert" className="text-destructive">{progress.error}</p>}
      {stage ? (
        <>
          <p className="text-sm">Keep this tab open. Stopping keeps all completed updates.</p>
          <Button variant="neutral" disabled={stopping} onClick={() => { stop(); setStopping(true); }}>
            {stopping ? "Stopping after this card…" : "Stop after this card"}
          </Button>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/admin?view=gallery&filter=all" prefetch={false}>Review saved cards</ButtonLink>
          {done - skipped.length < total && <Button variant="neutral" onClick={reset}>Show remaining cards</Button>}
        </div>
      )}
      {skipped.length > 0 && (
        <details>
          <summary className="cursor-pointer">Review skipped or unconfirmed cards</summary>
          <ul className="mt-2 space-y-2 text-sm wrap-anywhere">
            {skipped.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
