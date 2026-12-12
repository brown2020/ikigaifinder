"use client";

import { useTransition, type ReactNode } from "react";
import { redirect, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { curateCard } from "@/lib/galleryActions";
import type { GalleryCard } from "@/types";
import { useAuthStore } from "@/zustand";

export function AdminGate({ uid, children }: { uid: string; children: ReactNode }) {
  const active = useAuthStore((s) => s.uid);
  const ready = useAuthStore((s) => s.authReady);
  if (!ready) return null;
  if (active !== uid) redirect("/");
  return <>{children}</>;
}

export function ReviewButton({ uid, version, featured }: Pick<GalleryCard, "uid" | "version" | "featured">) {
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
    <Button variant={featured ? "neutral" : "primary"} isLoading={busy} onClick={decide}>
      {featured ? "Remove from gallery" : "Add to gallery"}
    </Button>
  );
}
