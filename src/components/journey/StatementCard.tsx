"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { Check, Heart, Sparkles, Star, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { Qualities } from "@/components/share/PurposePortrait";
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
  onRefine: (note: string) => void;
  onMoreLikeThis?: () => void;
  shortlisted: boolean;
  onToggleShortlist: () => void;
  busy: boolean;
}

export default function StatementCard({
  item, index, selected, onSelect, onDeselect, onEdit, onRefine, onMoreLikeThis, shortlisted, onToggleShortlist, busy,
}: StatementCardProps) {
  const [mode, setMode] = useState<"reading" | "refining" | "passed">("reading");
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
        disabled={busy}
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
            Set aside
            <Button variant="ghost" size="sm" onClick={() => setMode("reading")}>
              <Undo2 className="size-4" aria-hidden="true" /> Undo
            </Button>
          </div>
        ) : mode === "refining" ? (
          <>
            {future && <p className="mt-2 font-medium">{statement}</p>}
            <RefineStatement
              statement={statement}
              onCancel={() => setMode("reading")}
              onSave={(text) => { if (onEdit(text)) setMode("reading"); }}
              onRefine={onRefine}
              busy={busy}
            />
          </>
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
              onRefine={() => setMode("refining")}
              onPass={() => setMode("passed")}
              onMoreLikeThis={onMoreLikeThis}
            />
          </>
        )}
      </div>
    </li>
  );
}

function Reactions({ selected, busy, onToggle, onRefine, onPass, onMoreLikeThis }: {
  selected: boolean;
  busy: boolean;
  onToggle: () => void;
  onRefine: () => void;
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
        <Button size="sm" variant="ghost" disabled={busy} onClick={onRefine} className="h-11 px-2 text-primary">
          <Sparkles className="size-4" aria-hidden="true" /> Refine this
        </Button>
        {selected ? onMoreLikeThis && (
          <Button size="sm" variant="ghost" className="h-11 px-2" disabled={busy} onClick={onMoreLikeThis}>More like this</Button>
        ) : (
          <Button size="sm" variant="ghost" className="h-11 px-2 text-muted-foreground" onClick={onPass}>Not for me</Button>
        )}
      </div>
    </div>
  );
}

function focusDraft(field: HTMLTextAreaElement | null) {
  field?.focus();
}

function RefineStatement({ statement, onSave, onCancel, onRefine, busy }: {
  statement: string;
  onSave: (text: string) => void;
  onCancel: () => void;
  onRefine: (note: string) => void;
  busy: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState(statement);
  return (
    <div className="mt-4 border-t border-border pt-4">
      <Textarea
        key={editing ? "wording" : "note"}
        label={editing ? "Your wording" : "What feels right, and what would you change?"}
        placeholder={editing ? undefined : "I love mentoring, but I’d rather work with young founders than corporate teams."}
        value={editing ? draft : note}
        onChange={(e) => (editing ? setDraft : setNote)(e.target.value)}
        maxLength={editing ? 400 : 500}
        ref={focusDraft}
        className="min-h-28 px-3 text-base"
        disabled={busy}
      />
      <Button
        fullWidth
        className="mt-3 h-auto min-h-11 whitespace-normal px-3 py-2 text-sm"
        disabled={busy || (editing ? draft.trim().length < 10 : !note.trim())}
        onClick={() => editing ? onSave(draft.trim()) : onRefine(note.trim())}
      >
        {editing ? "Use this wording" : "Show me three refined futures"}
      </Button>
      <div className="mt-1 flex flex-wrap items-center justify-between">
        <Button variant="ghost" size="sm" className="h-11 px-2 text-primary" onClick={() => setEditing(!editing)}>
          {editing ? "Back to my note" : "Edit it myself"}
        </Button>
        <Button variant="ghost" size="sm" className="h-11 px-2" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
