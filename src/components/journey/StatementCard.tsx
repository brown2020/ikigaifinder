"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { Check, Heart, Shuffle, Star, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Qualities } from "@/components/share/PurposePortrait";
import { fieldClasses } from "@/components/ui/styles";
import { displayStatement } from "@/utils/ikigaiList";
import { landscapes } from "@/utils/portraits";
import { cn } from "@/utils/cn";
import type { IkigaiData } from "@/types";

interface StatementCardProps {
  item: IkigaiData;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onDeselect: () => void;
  onEdit: (text: string) => boolean;
  onMoreLikeThis?: () => void;
  shortlisted: boolean;
  onToggleShortlist: () => void;
  busy: boolean;
}

export default function StatementCard({
  item, index, selected, onSelect, onDeselect, onEdit, onMoreLikeThis, shortlisted, onToggleShortlist, busy,
}: StatementCardProps) {
  const [mode, setMode] = useState<"reading" | "editing" | "passed">("reading");
  const id = useId();
  const { future } = item;
  const statement = displayStatement(item.ikigai);
  const passed = mode === "passed" && !selected;

  return (
    <li
      aria-labelledby={id}
      className={cn(
        "relative flex min-w-0 animate-rise flex-col overflow-hidden rounded-3xl border bg-card transition-colors",
        selected ? "border-primary ring-2 ring-primary/20" : "border-border",
        passed && "self-start bg-muted"
      )}
    >
      <Image
        src={`/assets/future-${landscapes[index % landscapes.length]}.webp`}
        width={900}
        height={270}
        alt=""
        unoptimized
        className={cn("max-h-32 w-full object-cover", passed && "opacity-50")}
      />
      <button
        type="button"
        title={shortlisted ? "Remove from shortlist" : "Add to shortlist"}
        aria-label="Shortlist"
        aria-pressed={shortlisted}
        onClick={onToggleShortlist}
        className="absolute right-3 top-3 grid size-10 place-items-center rounded-full bg-card/90 shadow-sm hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Star className={cn("size-5", shortlisted && "fill-primary text-primary")} aria-hidden="true" />
      </button>
      <div className="flex flex-1 flex-col px-5 pb-3 pt-5 wrap-anywhere sm:px-6">
        <h3 id={id} className="font-display text-2xl font-semibold tracking-tight">
          {future?.title || statement}
        </h3>
        {passed ? (
          <div className="mt-2 flex items-center justify-between text-sm text-muted-foreground">
            Not quite
            <Button variant="ghost" size="sm" onClick={() => setMode("reading")}>
              <Undo2 className="size-4" aria-hidden="true" /> Undo
            </Button>
          </div>
        ) : mode === "editing" ? (
          <EditStatement
            statement={statement}
            onCancel={() => setMode("reading")}
            onSave={(text) => { if (onEdit(text)) setMode("reading"); }}
            onMoreLikeThis={onMoreLikeThis}
            busy={busy}
          />
        ) : (
          <>
            {future && (
              <>
                <Qualities words={future.qualities} index={index} />
                <p className="mt-2 font-medium">{statement}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{future.why}</p>
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer rounded py-2 font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">
                    Picture a moment
                  </summary>
                  <p className="font-display text-base italic leading-relaxed">{future.moment}</p>
                </details>
              </>
            )}
            <Reactions
              selected={selected}
              busy={busy}
              onToggle={selected ? onDeselect : onSelect}
              onEdit={() => setMode("editing")}
              onPass={() => setMode("passed")}
              onMoreLikeThis={onMoreLikeThis}
            />
          </>
        )}
      </div>
    </li>
  );
}

function Reactions({ selected, busy, onToggle, onEdit, onPass, onMoreLikeThis }: {
  selected: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onPass: () => void;
  onMoreLikeThis?: () => void;
}) {
  const Icon = selected ? Check : Heart;
  return (
    <div className="mt-auto pt-5">
      <Button fullWidth variant={selected ? "primary" : "secondary"} aria-pressed={selected} onClick={onToggle}>
        <Icon className="size-4" aria-hidden="true" />
        This feels like me
      </Button>
      <div className="mt-1 flex flex-wrap justify-center">
        <Button size="sm" variant="ghost" disabled={busy} onClick={onEdit}>
          {selected ? "Edit wording" : "Almost"}
        </Button>
        {selected ? onMoreLikeThis && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onMoreLikeThis}>More like this</Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={onPass}>Not quite</Button>
        )}
      </div>
    </div>
  );
}

function focusDraft(field: HTMLTextAreaElement | null) {
  field?.focus();
}

function EditStatement({ statement, onSave, onCancel, onMoreLikeThis, busy }: {
  statement: string;
  onSave: (text: string) => void;
  onCancel: () => void;
  onMoreLikeThis?: () => void;
  busy: boolean;
}) {
  const [draft, setDraft] = useState(statement);
  const id = useId();
  return (
    <div className="mt-4">
      <label htmlFor={id} className="text-sm font-medium">What would make this feel more like you?</label>
      <textarea
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={400}
        ref={focusDraft}
        className={cn(fieldClasses, "mt-2 min-h-28 py-3 [field-sizing:content]")}
      />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" disabled={busy || draft.trim().length < 10} onClick={() => onSave(draft.trim())}>
          Use this wording
        </Button>
      </div>
      {onMoreLikeThis && (
        <Button fullWidth variant="ghost" className="mt-3" onClick={onMoreLikeThis} disabled={busy}>
          <Shuffle className="size-4" aria-hidden="true" /> More like the original
        </Button>
      )}
    </div>
  );
}
