"use client";

import { useState, useTransition, type ReactNode } from "react";
import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";
import { redirect, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { curateCard } from "@/lib/galleryActions";
import type { AdminGalleryCard } from "@/types";
import { useAuthStore } from "@/zustand";
import SingleCardRender from "./SingleCardRender";

export function AdminGate({ uid, children }: { uid: string; children: ReactNode }) {
  const active = useAuthStore((s) => s.uid);
  const ready = useAuthStore((s) => s.authReady);
  if (!ready) return null;
  if (active !== uid) redirect("/");
  return <>{children}</>;
}

export function AdminTabLabel({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return pending ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />Loading {label}…</> : label;
}

export function GalleryOptions({ qualified, href }: { qualified: boolean; href: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" checked={qualified} disabled={pending} className="size-4 accent-primary"
          onChange={() => startTransition(() => router.replace(href, { scroll: false }))} />
        Only cards with a name, statement and custom background
      </label>
      <RefreshCards />
    </div>
  );
}

export function RefreshCards() {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button variant="neutral" size="sm" isLoading={pending} onClick={() => startTransition(() => router.refresh())}>
      Refresh
    </Button>
  );
}

export function CurationCard({ card }: { card: AdminGalleryCard }) {
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const unavailable = failed || !card.image;
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      {unavailable ? (
        <p className="grid aspect-square place-items-center rounded-xl bg-muted text-sm">Image unavailable</p>
      ) : (
        <Image src={card.image} unoptimized width={1080} height={1080} alt={card.statement || "Saved ikigai card"}
          onError={() => setFailed(true)} className="aspect-square w-full rounded-xl bg-muted object-contain" />
      )}
      <div className="wrap-anywhere">
        <h2 className="font-semibold">{card.owner}</h2>
        <p className="text-sm text-muted-foreground">{card.email || card.uid}</p>
        {card.name && card.name !== card.owner && <p className="text-sm">Card name: {card.name}</p>}
      </div>
      <p className="text-sm font-medium">
        {card.published ? (card.featured ? "Published · In gallery" : "Published · Not in gallery") : "Unpublished · Private preview"}
      </p>
      <p className="grow text-sm wrap-anywhere">{card.statement || "No statement saved."}</p>
      {card.issues.length > 0 && <p className="text-xs text-muted-foreground">{card.issues.join(" · ")}</p>}
      <SingleCardRender card={card} onUpdated={() => router.refresh()} />
      {card.published && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ReviewButton card={card} disabled={!card.version || (!card.featured && (unavailable || !card.statement))} />
          <Link href={`/ikigai/${card.uid}`} prefetch={false} target="_blank" rel="noopener noreferrer"
            className="text-sm font-medium text-primary underline">View page</Link>
        </div>
      )}
    </article>
  );
}

function ReviewButton({ card, disabled }: { card: AdminGalleryCard; disabled: boolean }) {
  const { uid, version, featured } = card;
  const [busy, startTransition] = useTransition();
  const router = useRouter();
  const decide = () => startTransition(async () => {
    try {
      const saved = await curateCard({ uid, version, feature: !featured });
      if (!saved) toast.error("The card or your access changed. Review the latest version.");
      else toast.success(featured ? "Removed from gallery" : "Added to gallery");
      router.refresh();
    } catch {
      toast.error("Couldn’t confirm the change. Refresh and try again.");
    }
  });
  return (
    <Button variant={featured ? "neutral" : "primary"} isLoading={busy} disabled={disabled} onClick={decide}
      aria-label={`${featured ? "Remove from gallery" : "Add to gallery"}: ${card.owner}`}>
      {featured ? "Remove from gallery" : "Add to gallery"}
    </Button>
  );
}
