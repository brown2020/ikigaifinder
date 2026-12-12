"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/styles";
import { trackJourney } from "@/firebase/analytics";
import type { StoryProps } from "./renderStory";

const titles = {
  futures: "My three futures",
  purpose: "My purpose portrait",
  friends: "How my friends see me",
};

export default function SocialPortrait(props: StoryProps) {
  const [snapshot, setSnapshot] = useState<StoryProps | null>(null);
  if (props.portraits.length !== (props.kind === "purpose" ? 1 : 3)) return null;
  if (props.kind === "friends" && props.counts?.length !== 3) return null;

  return (
    <>
      <Button variant="neutral" size="sm" aria-haspopup="dialog" onClick={() => setSnapshot(props)}>
        <Download className="size-4" aria-hidden="true" /> Save story
      </Button>
      {snapshot && <StoryPreview story={snapshot} onClose={() => setSnapshot(null)} />}
    </>
  );
}

function StoryPreview({ story, onClose }: { story: StoryProps; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const title = titles[story.kind];
  const [preview, setPreview] = useState<{ file: File; url: string; alt: string; canShare: boolean }>();
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    let disposed = false;
    let url: string;
    async function prepare() {
      try {
        const { renderStory } = await import("./renderStory");
        if (disposed) return;
        const { file, alt } = await renderStory(story, title);
        if (disposed) return;
        url = URL.createObjectURL(file);
        const canShare = !!navigator.share && !!navigator.canShare?.({ files: [file] });
        setPreview({ file, alt, url, canShare });
      } catch {
        if (!disposed) setError("Couldn’t create your story. Close this preview and try again.");
      }
    }
    void prepare();
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [story, title]);

  async function share(file: File) {
    setError("");
    try {
      await navigator.share({ files: [file] });
      void trackJourney("portrait_shared");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setError("Couldn’t share directly. Download the image to share it instead.");
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={heading}
      className="m-auto max-h-[94dvh] w-[min(94vw,26rem)] overscroll-contain rounded-3xl bg-card p-4 text-left text-foreground shadow-xl backdrop:bg-foreground/50"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold" id={heading}>{title}</h2>
          <p className="text-xs text-muted-foreground">
            1080 × 1920 PNG{story.kind === "friends" && " · Includes vote counts"}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close preview"
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted focus-visible:outline-ring"
          onClick={() => dialog.current?.close()}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      {preview ? (
        <>
          <Image
            unoptimized src={preview.url} alt={preview.alt} width={1080} height={1920}
            className="mx-auto h-auto max-h-[68dvh] w-auto rounded-xl"
          />
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <a download={preview.file.name} href={preview.url} className={buttonClasses({ variant: preview.canShare ? "neutral" : "primary" })}>
              <Download className="size-4" aria-hidden="true" /> Download
            </a>
            {preview.canShare && (
              <Button onClick={() => share(preview.file)}>
                <Share2 className="size-4" aria-hidden="true" /> Share
              </Button>
            )}
          </div>
        </>
      ) : !error && <p role="status" className="py-8 text-center text-sm">Preparing your story…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </dialog>
  );
}
