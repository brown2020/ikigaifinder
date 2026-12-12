"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Check, RefreshCw, Share2, Users, X } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { trackJourney } from "@/firebase/analytics";
import { manageFriendPoll } from "@/lib/friendPoll";
import { displayStatement } from "@/utils/ikigaiList";
import { purposePortraits } from "@/utils/portraits";
import { useAuthStore } from "@/zustand";
import type { FriendPoll, IkigaiData, PurposePortrait as Portrait } from "@/types";
import PurposePortrait from "./PurposePortrait";
import SocialPortrait from "./SocialPortrait";

interface Props {
  ideas: IkigaiData[];
  selected: IkigaiData | null;
  dashboard?: boolean;
}

export default function AskFriends({ ideas, selected, dashboard }: Props) {
  const uid = useAuthStore((s) => s.uid);
  const portraits = purposePortraits(ideas);
  if (!uid || (!dashboard && !portraits.length)) return null;
  return (
    <PollDialog key={uid} uid={uid} portraits={portraits} choice={selected?.ikigai}>
      {dashboard ? "Friends’ picks" : "Ask friends which one fits me"}
    </PollDialog>
  );
}

function PollDialog({ uid, portraits, choice, children }: {
  uid: string;
  portraits: Portrait[];
  choice?: string;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [poll, setPoll] = useState<FriendPoll | null | undefined>();
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  function run(command: Parameters<typeof manageFriendPoll>[1]) {
    setError(false);
    startTransition(async () => {
      try {
        const updated = await manageFriendPoll(uid, command);
        setPoll(updated);
        if (command.action === "create" && updated) void trackJourney("friend_invite_created");
      } catch {
        setError(true);
      }
    });
  }

  function open() {
    dialog.current?.showModal();
    setPoll(undefined);
    run({ action: "read" });
  }

  return (
    <>
      <Button variant="neutral" onClick={open} disabled={pending} aria-haspopup="dialog">
        <Users className="size-4" aria-hidden="true" /> {children}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        className="m-auto max-h-[90dvh] w-[min(94vw,36rem)] overscroll-contain rounded-3xl bg-background p-4 text-left text-foreground shadow-xl backdrop:bg-foreground/50 sm:p-6"
      >
        <div className="flex items-center justify-between">
          <Eyebrow>{poll ? "Friends’ picks" : "Private preview"}</Eyebrow>
          <button type="button" aria-label="Close" className="grid size-11 place-items-center rounded-full hover:bg-muted focus-visible:outline-ring" onClick={() => dialog.current?.close()}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <h2 id={heading} className="font-display text-3xl font-semibold">Which one is me?</h2>
        {error ? (
          <p role="alert" className="mt-4 text-destructive">
            We couldn’t update your invitation. <button className="underline" onClick={() => run({ action: "read" })}>Reload</button>
          </p>
        ) : poll === undefined ? (
          <p role="status">Checking for an invitation…</p>
        ) : poll ? (
          <Picks
            key={poll.token}
            poll={poll}
            choice={choice}
            pending={pending}
            refresh={() => run({ action: "read" })}
            end={() => run({ action: "end", token: poll.token })}
          />
        ) : (
          <Preview portraits={portraits} pending={pending} create={() => run({ action: "create", portraits })} />
        )}
      </dialog>
    </>
  );
}

function Preview({ portraits, pending, create }: { portraits: Portrait[]; pending: boolean; create: () => void }) {
  if (!portraits.length) {
    return (
      <>
        <p className="mt-3">No active invitation. Explore three futures to ask friends for their pick.</p>
        <ButtonLink href="/generate-ikigai" className="mt-4">See my ideas</ButtonLink>
      </>
    );
  }
  return (
    <>
      <p className="mt-2 text-sm text-muted-foreground">
        Anyone with the link can see these three portraits and vote anonymously. Check the wording before sharing. Your answers, scores and choice stay private.
      </p>
      <ol className="my-4 space-y-2">
        {portraits.map((portrait, index) => (
          <li key={portrait.statement} className="rounded-2xl border bg-card">
            <PurposePortrait portrait={portrait} index={index} compact />
          </li>
        ))}
      </ol>
      <Button fullWidth isLoading={pending} onClick={create}>Create voting link</Button>
      <p className="mt-2 text-center text-xs text-muted-foreground">End the invitation anytime from My ikigai.</p>
    </>
  );
}

function Picks({ poll, choice, pending, refresh, end }: {
  poll: FriendPoll;
  choice?: string;
  pending: boolean;
  refresh: () => void;
  end: () => void;
}) {
  const total = poll.counts.reduce((sum, count) => sum + count, 0);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <div className="mt-2 flex items-center justify-between gap-2 text-sm">
        <p aria-live="polite" className="wrap-anywhere">{summarizePicks(poll, total, choice)}</p>
        <Button variant="ghost" size="sm" isLoading={pending} onClick={refresh}>
          <RefreshCw className="size-4" aria-hidden="true" /> Refresh
        </Button>
      </div>
      <ol className="my-4 space-y-3">
        {poll.portraits.map((portrait, index) => (
          <li key={portrait.statement} className="overflow-hidden rounded-2xl border bg-card">
            <PurposePortrait portrait={portrait} index={index} compact />
            <div className="flex justify-between px-4 pb-2 text-sm font-medium">
              <span className="text-primary">{choice && displayStatement(choice) === portrait.statement ? "Your pick" : ""}</span>
              <span>{poll.counts[index]} {poll.counts[index] === 1 ? "vote" : "votes"}</span>
            </div>
            <div className="h-1 bg-muted"><div className="h-full bg-primary" style={{ width: `${100 * poll.counts[index] / (total || 1)}%` }} /></div>
          </li>
        ))}
      </ol>
      {confirm ? (
        <div className="text-center">
          <p className="mb-3 text-sm">This will disable the link and delete all votes.</p>
          <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="danger" onClick={end} disabled={pending}>End and delete</Button>
        </div>
      ) : (
        <>
          {total < 100 ? <InviteLink token={poll.token} /> : <p>This invitation has reached 100 votes.</p>}
          {total > 0 && (
            <div className="mt-3 text-center">
              <SocialPortrait kind="friends" portraits={poll.portraits} counts={poll.counts} />
            </div>
          )}
          <p className="mt-3 text-center text-xs text-muted-foreground">Vote counts stay private unless you share the story. End this invitation to share a different set.</p>
          <Button variant="ghost" size="sm" fullWidth className="mt-2" onClick={() => setConfirm(true)}>End invitation</Button>
        </>
      )}
    </>
  );
}

function summarizePicks({ portraits, counts }: FriendPoll, total: number, choice?: string) {
  if (!total) return "Waiting for the first pick";
  const top = Math.max(...counts);
  if (counts.indexOf(top) !== counts.lastIndexOf(top)) return `It’s a tie after ${total} votes. Which side of you does each friend see?`;
  const favorite = portraits[counts.indexOf(top)];
  if (total === 1) return `The first vote went to ${favorite.title}.`;
  const result = `${top} of ${total} votes went to ${favorite.title}.`;
  if (!choice || !portraits.some((item) => item.statement === displayStatement(choice))) return result;
  return favorite.statement === displayStatement(choice)
    ? `${result} That’s your pick, too.`
    : `${result} What might your friends notice that you take for granted?`;
}

function InviteLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");

  async function share() {
    const url = new URL(`/pick/${token}`, window.location.origin).href;
    try {
      if (navigator.share) {
        await navigator.share({ text: "Which of these three futures feels most like me? Pick one for me.", url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
      void trackJourney("friend_invite_shared");
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setManual(url);
    }
  }

  return (
    <>
      <Button fullWidth onClick={share}>
        {copied ? <Check className="size-4" /> : <Share2 className="size-4" />}
        {copied ? "Link copied" : "Share or copy link"}
      </Button>
      {manual && (
        <label className="mt-3 block text-sm">Copy this link to send it yourself
          <input className="mt-2 w-full border p-2" readOnly value={manual} onFocus={(e) => e.target.select()} onCopy={() => void trackJourney("friend_invite_shared")} />
        </label>
      )}
    </>
  );
}
