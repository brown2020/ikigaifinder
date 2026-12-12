"use client";

import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { fieldClasses } from "@/components/ui/styles";
import type { CardRenderInput } from "@/types";
import type { renderCard } from "./renderCard";

type Preview = Awaited<ReturnType<typeof renderCard>>;
type Progress = { total: number; saved: number; skipped: string[] };

export default function RenderCards({ cards }: { cards: CardRenderInput[] }) {
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<Progress>();
  const active = useRef<AbortController | null>(null);
  const selected = cards[index];
  const published = cards.filter((card) => card.published).length;

  useEffect(() => () => active.current?.abort(), []);

  async function previewCard() {
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const { renderCard } = await import("./renderCard");
      setPreview(await renderCard(selected, controller.signal));
    } catch (err) {
      setError(`${reason(err)}. Try another card.`);
    } finally {
      setBusy(false);
    }
  }

  async function run(all: boolean) {
    const queue = all ? cards : [selected];
    if (!preview || !window.confirm(`Replace ${all ? `all ${cards.length} saved cards, including private cards` : "this card"} with the new formatting? Public pages will immediately show the new images.`)) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    let result: Progress = { total: queue.length, saved: 0, skipped: [] };
    setProgress(result);
    try {
      const { renderCard, saveRender } = await import("./renderCard");
      // Each capture clones the document. Keep just one clone and upload in flight.
      const processNext = async (index: number): Promise<void> => {
        const card = queue[index];
        if (!card || controller.signal.aborted) return;
        try {
          const image = card === selected ? preview : await renderCard(card, controller.signal);
          if (controller.signal.aborted) return;
          await saveRender(card.uid, image, controller.signal);
          result = { ...result, saved: result.saved + 1 };
        } catch (err) {
          const message = reason(err);
          result = { ...result, skipped: [...result.skipped, `${card.uid}: ${message}`] };
          if (message === "Admin session expired") controller.abort();
        }
        setProgress(result);
        return processNext(index + 1);
      };
      await processNext(0);
    } finally {
      setBusy(false);
    }
  }

  if (progress) return <RunStatus progress={progress} busy={busy} stop={() => active.current?.abort()} />;
  return (
    <div className="grid items-start gap-6 md:grid-cols-2">
      <div className="min-w-0 space-y-5">
        <p className="font-medium">{cards.length} saved cards · {published} published · {cards.length - published} private</p>
        <p>Preview the current layout using existing artwork and the saved statement. Cards without a public name say “My Ikigai”. No new AI images are generated.</p>
        <p className="text-sm text-muted-foreground">Re-rendering all cards includes every page, regardless of filters. Publication and gallery selections stay the same. Original images are retained.</p>
        <label className="block text-sm font-medium">
          Preview a card
          <select className={`${fieldClasses} mt-2 h-11 w-full`} value={index} disabled={busy}
            onChange={(event) => { setIndex(Number(event.target.value)); setPreview(undefined); setError(""); }}>
            {cards.map((card, i) => (
              <option key={card.uid} value={i}>{card.name || "My Ikigai"} · {card.published ? "Published" : "Private"} · {card.uid}</option>
            ))}
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {preview ? (
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => run(true)}>Re-render all {cards.length} cards</Button>
            <Button variant="neutral" onClick={() => run(false)}>Only this card</Button>
          </div>
        ) : <Button isLoading={busy} loadingText="Rendering…" onClick={previewCard}>Preview new formatting</Button>}
      </div>
      {preview && (
        <figure className="min-w-0">
          <canvas width={1080} height={1080} className="w-full rounded-2xl"
            ref={(canvas) => { canvas?.getContext("2d")?.drawImage(preview.canvas, 0, 0); }} />
          <figcaption className="mt-2 text-sm text-muted-foreground">Preview only · No changes saved</figcaption>
        </figure>
      )}
    </div>
  );
}

function reason(err: unknown) {
  return err instanceof Error ? err.message : "Render failed";
}

function RunStatus({ progress, busy, stop }: { progress: Progress; busy: boolean; stop: () => void }) {
  const { saved, skipped, total } = progress;
  const done = saved + skipped.length;
  return (
    <div className="max-w-xl space-y-4">
      <p role="status">{busy ? "Re-rendering" : done < total ? "Stopped" : "Finished"} · {saved} saved · {skipped.length} skipped or unconfirmed · {total - done} remaining</p>
      <progress aria-label="Cards processed" className="w-full accent-primary" max={total} value={done} />
      {busy ? (
        <>
          <p className="text-sm">Keep this tab open until the run finishes.</p>
          <Button variant="neutral" onClick={stop}>Stop</Button>
        </>
      ) : <ButtonLink href="/admin?view=gallery&filter=all" prefetch={false}>Review saved cards</ButtonLink>}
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
