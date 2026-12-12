"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { CheckCircle2, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { fieldClasses } from "@/components/ui/styles";
import type { CardArtwork, CardRenderInput } from "@/types";
import { displayStatement } from "@/utils/ikigaiList";
import type { Preview } from "./renderCard";

type Props = { card: CardRenderInput; onUpdated: () => void; onBusy?: (busy: boolean) => void };
type Action = "reading" | "rendering" | "saving";

export default function SingleCardRender({ card, onUpdated, onBusy }: Props) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [phase, setPhase] = useState<Action>();
  const initialText = card.needsTranscription ? "" : card.statement;
  const [statement, setStatement] = useState(initialText);
  const [artwork, setArtwork] = useState<CardArtwork>("saved");
  const [preview, setPreview] = useState<Preview>();
  const [loaded, setLoaded] = useState("");
  const [error, setError] = useState("");
  const current = card.isCurrent || completed;
  const original = `/api/admin/users/${card.uid}/cover${preview?.generation ? `?generation=${preview.generation}` : ""}`;
  useEffect(() => () => active.current?.abort(), []);

  function close() {
    active.current?.abort();
    active.current = null;
    dialog.current?.close();
    setOpen(false);
    setPhase(undefined);
    setStatement(initialText);
    setArtwork("saved");
    setPreview(undefined);
    setError("");
    setLoaded("");
    onBusy?.(false);
  }

  async function run(action: Action) {
    if (active.current || current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setPhase(action);
    setError("");
    try {
      const { readStatement, renderCard, saveRender } = await import("./renderCard");
      if (signal.aborted) return;
      let saved = false;
      if (action === "saving") {
        if (!preview || preview.fallback || loaded !== original) return;
        saved = await saveRender(card.uid, preview, signal);
      } else {
        let text = statement;
        if (action === "reading") {
          text = await readStatement(card, signal);
          if (signal.aborted) return;
          setStatement(text);
          setPreview(undefined);
          setPhase("rendering");
        }
        const image = await renderCard({ ...card, statement: text }, signal, artwork);
        if (image) {
          if (!signal.aborted) {
            if (image.recovery?.artwork === "history") setArtwork("history");
            setPreview(image);
            dialog.current?.scrollTo({ top: 0 });
          }
          return;
        }
      }
      if (signal.aborted) return;
      close();
      setCompleted(true);
      toast.success(saved ? "Updated this card" : "This card is already current");
      onUpdated();
    } catch (err) {
      if (signal.aborted) return;
      setError(err instanceof Error ? err.message : "Couldn’t update this card.");
      setPreview(undefined);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPhase(undefined);
      }
    }
  }

  if (current) return (
    <p role="status" className="flex items-center gap-2 text-sm font-medium text-success">
      <CheckCircle2 className="size-4" aria-hidden="true" />Current format
    </p>
  );
  return (
    <div>
      <Button variant="neutral" onClick={() => {
        setOpen(true);
        onBusy?.(true);
        dialog.current?.showModal();
        void run(initialText ? "rendering" : "reading");
      }}>Re-render card</Button>
      <dialog ref={dialog} aria-labelledby={title} onCancel={(event) => {
        event.preventDefault();
        if (phase !== "saving") close();
      }} className="m-auto max-h-[92dvh] w-[94vw] max-w-3xl overflow-y-auto rounded-2xl bg-card p-4 text-foreground shadow-xl backdrop:bg-foreground/50 sm:p-6">
        {open && <div className="space-y-4">
          <h2 id={title} className="font-display text-2xl font-semibold">Re-render card</h2>
          <Comparison original={original} onLoad={setLoaded} preview={preview} phase={phase} />
          {loaded === "failed" && <p role="alert">Original image unavailable. Refresh before saving.</p>}
          <fieldset disabled={!!phase} className="min-w-0 space-y-3">
            <label className="block text-sm font-medium">
              Original statement
              <textarea className={`${fieldClasses} mt-1 py-2`} rows={3} maxLength={2000} value={statement}
                onChange={(event) => { setStatement(event.target.value); setPreview(undefined); setError(""); }} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => run("reading")}>Read text from image</Button>
              {card.statement && statement !== card.statement && (
                <Button size="sm" variant="ghost" onClick={() => { setStatement(card.statement); setPreview(undefined); setError(""); }}>
                  {card.needsTranscription ? "Use current choice" : "Restore saved text"}
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">Check every word against the image. Saved text may be a later choice, and text recognition can make mistakes.</p>
            <label className="block text-sm font-medium">
              Background
              <select className={`${fieldClasses} mt-1 h-11`} value={artwork}
                onChange={(event) => { setArtwork(event.target.value as CardArtwork); setPreview(undefined); setError(""); }}>
                <option value="saved">Automatic · saved or matching artwork</option>
                <option value="history">Match original from history</option>
                <option value="restored">Restore from card image</option>
                <option value="forest">Original forest</option>
              </select>
            </label>
          </fieldset>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <p className="text-sm font-medium">{card.published ? "Saving updates the public page immediately." : "This card will stay private."} The user’s current choice won’t change.</p>
          <div className="sticky -bottom-4 flex flex-wrap items-center gap-2 bg-card py-2 sm:-bottom-6">
            <RenderAction phase={phase} artwork={artwork} preview={preview} run={run}
              disabled={preview ? loaded !== original : !displayStatement(statement)}
              acceptReplacement={(image) => {
                if (image.recovery) setArtwork(image.recovery.artwork);
                setPreview({ ...image, fallback: false });
              }} />
            <Button variant="ghost" disabled={phase === "saving"} onClick={close}>Cancel</Button>
          </div>
        </div>}
      </dialog>
    </div>
  );
}

function Comparison({ original, onLoad, preview, phase }: {
  original: string; onLoad: (source: string) => void; preview?: Preview; phase?: Action;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <figure>
        <figcaption className="mb-1 text-sm font-medium">Original</figcaption>
        <Image key={original} src={original} unoptimized loading="eager" alt="Original saved card"
          width={1080} height={1080} className="aspect-square w-full rounded-xl object-contain"
          onLoad={() => onLoad(original)} onError={() => onLoad("failed")} />
      </figure>
      <figure>
        <figcaption className="mb-1 text-sm font-medium">New preview</figcaption>
        {preview ? (
          <canvas width={1080} height={1080} className="w-full rounded-xl" aria-label={preview.recovery?.statement}
            ref={(canvas) => { canvas?.getContext("2d")?.drawImage(preview.canvas, 0, 0); }} />
        ) : (
          <div className="grid place-items-center rounded-xl bg-muted p-5 text-center text-sm text-muted-foreground sm:aspect-square">
            {phase === "rendering" ? "Preparing preview…" : "Check the statement and background, then preview."}
          </div>
        )}
        {preview?.recovery?.artwork === "restored" && (
          <p role="status" className="mt-2 rounded-xl bg-muted p-3 text-sm">
            Restored from the card image. Areas behind the old lettering are approximate.
            Check for leftover text or blurred details before saving.
          </p>
        )}
        {preview?.fallback && preview.recovery?.artwork === "forest" && (
          <p role="status" className="mt-2 rounded-xl bg-muted p-3 text-sm">
            No earlier match found. The forest is a replacement, not the original. Accept it below or cancel to keep the original.
          </p>
        )}
        {preview?.recovery?.artwork === "history" && (
          <p role="status" className="mt-2 text-sm text-success">Matched earlier artwork. Compare it with the original before saving.</p>
        )}
      </figure>
    </div>
  );
}

function RenderAction({ phase, artwork, preview, disabled, run, acceptReplacement }: {
  phase?: Action; artwork: CardArtwork; preview?: Preview; disabled: boolean;
  run: (action: Action) => void; acceptReplacement: (image: Preview) => void;
}) {
  if (phase) return (
    <span role="status" className="flex items-center gap-2 text-sm">
      <Loader2 className="size-5 animate-spin" aria-hidden="true" />
      {phase === "reading" ? "Reading text…" : phase === "saving" ? "Saving card…" :
        artwork === "forest" ? "Rendering preview…" : "Checking artwork…"}
    </span>
  );
  if (preview?.fallback) return (
    <Button disabled={disabled} variant="neutral" onClick={() => acceptReplacement(preview)}>
      {preview.recovery?.artwork === "restored" ? "Use restored artwork" : "Use forest instead"}
    </Button>
  );
  return (
    <Button disabled={disabled} onClick={() => run(preview ? "saving" : "rendering")}>
      {preview ? "Save this card" : "Preview card"}
    </Button>
  );
}
