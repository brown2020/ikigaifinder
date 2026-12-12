"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Check, Heart } from "lucide-react";
import PurposePortrait from "@/components/share/PurposePortrait";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import type { PurposePortrait as Portrait } from "@/types";

function voteMarker(token: string) {
  const key = `ikigai:pick:${token}`;
  const marker = localStorage.getItem(key) ?? crypto.randomUUID();
  localStorage.setItem(key, marker);
  return marker;
}

const messages = {
  recorded: "Your pick is in",
  already: "You’ve already voted here",
  full: "This invitation is full",
  closed: "This invitation has ended",
  owner: "This is your invitation",
};

export default function FriendBallot({ token, portraits }: { token: string; portraits: Portrait[] }) {
  const [choice, setChoice] = useState<number | null>(null);
  const [result, setResult] = useState<keyof typeof messages | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function vote() {
    if (pending || choice === null) return;
    setError("");
    try {
      const response = await fetch("/api/friend-vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, choice, voter: voteMarker(token) }),
      });
      if (!response.ok) throw new Error();
      const { result } = await response.json();
      if (!Object.hasOwn(messages, result)) throw new Error();
      setResult(result);
    } catch {
      setError("We couldn’t confirm your vote. Check your connection and allow browser storage, then try again.");
    }
  }

  if (result) {
    return (
      <section className="mx-auto max-w-lg px-5 py-16 text-center" role="status">
        <Heart className="mx-auto mb-4 size-8 text-primary" aria-hidden="true" />
        <h1 className="font-display text-4xl font-semibold">{messages[result]}</h1>
        {result === "recorded" && choice !== null && (
          <p className="mt-4 text-lg">You chose {portraits[choice].title}. Your friend sees the count, not your name.</p>
        )}
        {result === "owner" ? (
          <ButtonLink className="mt-8" href="/dashboard">See friends’ picks</ButtonLink>
        ) : (
          <>
            <p className="mt-8 text-muted-foreground">What might your friends pick for you?</p>
            <ButtonLink className="mt-4" href="/ikigai-finder/quick?via=friend" rel="noreferrer">Discover my three futures <ArrowRight className="size-4" /></ButtonLink>
            <p className="mt-3 text-sm text-muted-foreground">Four questions · Free · Sign in for your results</p>
          </>
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8 text-center sm:py-12 lg:max-w-6xl">
      <Eyebrow>A question from a friend</Eyebrow>
      <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-6xl">Which one is <em className="font-normal text-primary">me?</em></h1>
      <p className="mt-3 text-muted-foreground sm:text-lg">Pick the future that reminds you most of the person who sent this.</p>
      <fieldset disabled={pending} className="mt-7 grid min-w-0 gap-3 lg:grid-cols-3 lg:gap-5">
        <legend className="sr-only">Your pick</legend>
        {portraits.map((portrait, index) => (
          <label key={portrait.statement} className="flex min-w-0 cursor-pointer items-center overflow-hidden rounded-3xl border bg-card pr-3 transition-colors has-checked:border-primary has-checked:ring-2 has-checked:ring-primary/20 has-focus-visible:outline-2 has-focus-visible:outline-ring hover:border-primary lg:flex-col lg:justify-between lg:pr-0">
            <input
              className="peer sr-only"
              type="radio"
              name="pick"
              checked={choice === index}
              onChange={() => setChoice(index)}
            />
            <PurposePortrait portrait={portrait} index={index} />
            <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full border border-border-strong peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground lg:my-6 lg:size-9">
              {choice === index && <Check className="size-4" />}
            </span>
          </label>
        ))}
      </fieldset>
      {error && <p className="mt-4 text-destructive" role="alert">{error}</p>}
      <Button size="lg" className="mt-6" onClick={() => startTransition(vote)} disabled={choice === null} isLoading={pending} loadingText="Sending…">
        Send my vote <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
      <p className="mt-3 text-sm text-muted-foreground">Anonymous · One vote per browser · No account needed</p>
    </section>
  );
}
