"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Check, Download, Globe, Link2, Lock } from "lucide-react";
import toast from "react-hot-toast";
import {
  EmailShareButton,
  FacebookShareButton,
  LinkedinShareButton,
} from "react-share";
import { Button } from "@/components/ui/Button";
import { VerificationButton } from "@/components/auth/EmailVerification";
import { useAuthStore } from "@/zustand/useAuthStore";
import { useIkigaiStore } from "@/zustand/useIkigaiStore";
import { publicationStatus } from "@/lib/galleryActions";
import { absoluteSiteUrl } from "@/utils/siteUrl";
import { downloadImage } from "@/utils/downloadImage";
import { cn } from "@/utils/cn";

const SHARE_TITLE = "I found my ikigai";

interface SharePanelProps {
  userId: string;
  coverImage: string;
  initialSharable: boolean;
  onSharableChange?: (sharable: boolean) => void;
  className?: string;
}

const socialClass =
  "inline-flex h-10 items-center justify-center rounded-full border border-border-strong bg-card px-4 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-40";

export default function SharePanel({ userId, coverImage, initialSharable, onSharableChange, className }: SharePanelProps) {
  const verified = useAuthStore((s) => s.uid === userId && s.authEmailVerified);
  const [sharable, setSharable] = useState(initialSharable);
  const [updating, setUpdating] = useState(false);
  const toggling = useRef(false);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  // The canonical origin renders the same text on the server and in the browser.
  const url = absoluteSiteUrl(`/ikigai/${userId}`);

  const recordPublication = (published: boolean) => {
    setSharable(published);
    useIkigaiStore.getState().recordPublication(userId, published);
    onSharableChange?.(published);
  };

  const toggle = async () => {
    if (toggling.current) return;
    if (sharable && !window.confirm("Unpublish this page? The link will stop working and your card will leave the gallery.")) return;
    toggling.current = true;
    setUpdating(true);
    const next = !sharable;
    try {
      const res = await fetch("/api/ikigai/sharing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, sharable: next, coverImage }),
      });
      if (res.status === 409) {
        toast.error("Your card changed. Refresh to review it before publishing.");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      recordPublication(next);
      toast.success(next ? "Page published" : "Page unpublished");
    } catch {
      const status = await publicationStatus(userId).catch(() => null);
      if (status && status.coverImage === coverImage) {
        recordPublication(status.sharable);
        if (status.sharable === next) return;
      }
      toast.error("We couldn't confirm the change. Refresh to check your page.");
    } finally {
      toggling.current = false;
      setUpdating(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. You can copy the link from the address bar on your public page.");
    }
  };

  const download = async () => {
    setDownloading(true);
    try {
      await downloadImage(coverImage, "my-ikigai.png");
    } catch {
      toast.error("Download failed. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className={cn("rounded-2xl border border-border bg-card p-5 sm:p-6", className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex gap-3">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-full",
              sharable ? "bg-[#e3f1ea] text-success" : "bg-muted text-muted-foreground"
            )}
            aria-hidden="true"
          >
            {sharable ? <Globe className="size-5" /> : <Lock className="size-5" />}
          </span>
          <div>
            <p className="font-medium">
              {sharable ? "Published" : "Private"}
            </p>
            <p className="text-sm text-muted-foreground">
              {sharable ? "Anyone can see your card and ikigai map." : "Publishing makes your card and ikigai map public."}{" "}
              Our team may feature published cards in the{" "}
              <Link href="/gallery" prefetch={false} className="text-primary underline">community gallery</Link>.
            </p>
          </div>
        </div>
      </div>

      {!sharable && (verified ? (
        <Button className="mt-5" fullWidth isLoading={updating} onClick={toggle}>Publish page</Button>
      ) : <div className="mt-5"><VerificationButton>Verify email to publish</VerificationButton></div>)}
      {sharable && (
        <div className="mt-5 space-y-3 animate-fade-in">
          <div className="flex items-center gap-2 rounded-full border border-border bg-background py-1 pl-4 pr-1">
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{url}</span>
            <Button size="sm" onClick={copy} leftIcon={copied ? <Check className="size-4" aria-hidden="true" /> : <Link2 className="size-4" aria-hidden="true" />}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <LinkedinShareButton url={url} resetButtonStyle={false} className={socialClass}>
              LinkedIn
            </LinkedinShareButton>
            <FacebookShareButton url={url} hashtag="#ikigai" resetButtonStyle={false} className={socialClass}>
              Facebook
            </FacebookShareButton>
            <EmailShareButton url={url} subject={SHARE_TITLE} body="Here's my ikigai:" resetButtonStyle={false} className={socialClass}>
              Email
            </EmailShareButton>
          </div>
        </div>
      )}

      <Button
        variant="neutral"
        fullWidth
        className="mt-5"
        onClick={download}
        isLoading={downloading}
        loadingText="Preparing…"
        leftIcon={<Download className="size-4" aria-hidden="true" />}
      >
        Download image
      </Button>
      {sharable && (
        <Button variant="ghost" className="mt-2 text-sm text-muted-foreground" fullWidth isLoading={updating} onClick={toggle}>
          Unpublish page
        </Button>
      )}
    </div>
  );
}
