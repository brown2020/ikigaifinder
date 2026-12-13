"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { User, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { fieldClasses } from "@/components/ui/styles";
import { ADMIN_EMAIL_FROM, EMAIL_BATCH_SIZE, INACTIVE_DAYS } from "@/constants/adminEmail";
import { previewGroupEmail, sendGroupEmail } from "@/lib/adminEmail";
import type { EmailAudience } from "@/lib/validation";
import { EmailBodyPreview, EmailComposer, EmailFields } from "./AdminEmail";

type Preview = Extract<Awaited<ReturnType<typeof previewGroupEmail>>, { recipients: unknown }>;
const all = { inactive: "any", purpose: "any", moonshot: "any", image: "any", card: "any", published: "any" } as const;
const presets = [
  ["All users", {}], ["Inactive 30+ days", { inactive: "30" }],
  ["Purpose, no Moonshot", { purpose: "yes", moonshot: "no" }],
  ["With AI image", { image: "yes" }], ["Without AI image", { image: "no" }],
] as const;
const statuses = [
  ["purpose", "Purpose chosen"], ["moonshot", "Moonshot recorded"], ["image", "AI image"],
  ["card", "Saved card"], ["published", "Published card"],
] as const;

export default function EmailWorkspace() {
  const [group, setGroup] = useState(true);
  const [sending, setSending] = useState(false);
  return (
    <div className="max-w-3xl space-y-5">
      <div role="group" aria-label="Recipients" className="flex flex-wrap gap-2">
        <Button aria-pressed={group} variant={group ? "primary" : "neutral"} onClick={() => setGroup(true)}>
          <Users className="size-4" /> Group
        </Button>
        <Button aria-pressed={!group} variant={group ? "neutral" : "primary"} disabled={sending} onClick={() => setGroup(false)}>
          <User className="size-4" /> One person
        </Button>
      </div>
      {group ? <GroupComposer setSending={setSending} /> : <EmailComposer />}
    </div>
  );
}

function Filters({ audience, change }: { audience: EmailAudience; change: (value: EmailAudience) => void }) {
  return (
    <>
      <label className="block text-sm font-medium">Email type
        <select className={`${fieldClasses} mt-1 h-11`} value={audience.kind}
          onChange={(e) => change({ ...audience, kind: e.target.value as EmailAudience["kind"] })}>
          <option value="notice">Essential account notice</option>
          <option value="reminder">Journey reminder · opted in only</option>
        </select>
      </label>
      <p className="text-sm text-muted-foreground">
        {audience.kind === "notice" ? "Only for necessary service updates. Choose Journey reminder for invitations to return or finish a step."
          : "Only users who turned on reminders in Profile qualify. Each email includes an unsubscribe link."}
      </p>
      <div>
        <p className="mb-2 text-sm font-medium">Start with a preset, then refine the filters below</p>
        <div className="flex flex-wrap gap-2">
          {presets.map(([label, preset]) => {
            const values = { ...all, ...preset };
            const selected = audience.inactive === values.inactive && statuses.every(([key]) => audience[key] === values[key]);
            return (
              <Button key={label} size="sm" variant={selected ? "primary" : "neutral"} aria-pressed={selected}
                onClick={() => change({ ...values, kind: audience.kind })}>{label}</Button>
            );
          })}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">Inactive for
          <select className={`${fieldClasses} mt-1 h-11`} value={audience.inactive}
            onChange={(e) => change({ ...audience, inactive: e.target.value as EmailAudience["inactive"] })}>
            {INACTIVE_DAYS.map((days) => <option key={days} value={days}>{days === "any" ? "Any duration" : `${days}+ days`}</option>)}
          </select>
        </label>
        {statuses.map(([key, label]) => (
          <label key={key} className="text-sm font-medium">{label}
            <select className={`${fieldClasses} mt-1 h-11`} value={audience[key]}
              onChange={(e) => change({ ...audience, [key]: e.target.value })}>
              <option value="any">Any</option><option value="yes">Yes</option><option value="no">No</option>
            </select>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">All filters apply together. Inactivity uses the latest sign-up, sign-in or saved journey change. Unknown dates don’t qualify. AI image means a saved custom background, separate from a finished card.</p>
      {audience.moonshot !== "any" && <p className="text-sm">Moonshot uses the ID recorded in the profile. This app doesn’t create Moonshots or check other apps.</p>}
    </>
  );
}

function AudienceSummary({ preview }: { preview: Preview }) {
  return (
    <div className="space-y-2 rounded-xl bg-muted p-4 text-sm">
      <p role="status"><strong>{preview.recipients.length} {preview.recipients.length === 1 ? "recipient" : "recipients"}</strong> · {preview.matching} matching accounts</p>
      <p>Excluded: {preview.unavailable} disabled or without verified email, {preview.notSubscribed} not subscribed, {preview.duplicate} duplicate addresses.</p>
      {preview.recipients.length > 0 && <details>
        <summary className="cursor-pointer font-medium">View recipients</summary>
        <ul className="mt-2 max-h-48 overflow-auto wrap-anywhere">
          {preview.recipients.map(({ uid, expectedEmail }) => <li key={uid}>{expectedEmail}</li>)}
        </ul>
      </details>}
      {!preview.configured && <p>Preview only. Sending is disabled in this environment.</p>}
    </div>
  );
}

function GroupComposer({ setSending }: { setSending: (value: boolean) => void }) {
  const [audience, setAudience] = useState<EmailAudience>({ ...all, kind: "notice" });
  const [preview, setPreview] = useState<Preview>();
  const [loading, start] = useTransition();
  const [error, setError] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [review, setReview] = useState(false);
  function previewAudience() {
    setPreview(undefined);
    setError("");
    start(async () => {
      try {
        const result = await previewGroupEmail(audience);
        if ("recipients" in result) setPreview(result);
        else setError(result.error);
      } catch {
        setError("Couldn’t preview this audience. Try again.");
      }
    });
  }
  function edit() {
    setReview(false);
    setPreview(undefined);
  }
  if (review && preview) return (
    <GroupReview {...{ audience, preview, subject, message, setSending, edit }}
      reset={() => { edit(); setSubject(""); setMessage(""); }} />
  );
  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="font-display text-2xl font-semibold">Choose an audience</h2>
      <fieldset disabled={loading} className="min-w-0 space-y-4">
        <Filters audience={audience} change={(next) => { setAudience(next); setPreview(undefined); setError(""); }} />
        <Button variant="neutral" isLoading={loading} loadingText="Checking accounts…" onClick={previewAudience}>
          {preview ? "Refresh audience" : "Preview audience"}
        </Button>
      </fieldset>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {preview && <AudienceSummary preview={preview} />}
      <p className="border-t border-border pt-5 text-sm">From: {ADMIN_EMAIL_FROM}</p>
      <p className="text-sm text-muted-foreground">Use Insert Ikigai link to personalize each email. Don’t paste a specific user’s link or include private details or promotions.</p>
      <EmailFields {...{ subject, message, setSubject, setMessage }} />
      <Button disabled={!preview?.recipients.length || !subject.trim() || !message.trim()} onClick={() => setReview(true)}>Review group email</Button>
    </section>
  );
}

type ReviewProps = {
  audience: EmailAudience; preview: Preview; subject: string; message: string;
  setSending: (value: boolean) => void; edit: () => void; reset: () => void;
};

function useGroupDelivery({ audience, preview, subject, message, setSending }: ReviewProps) {
  const [progress, setProgress] = useState({ processed: 0, accepted: 0 });
  const [sending, start] = useTransition();
  const [error, setError] = useState("");
  const active = useRef(true);
  const total = preview.recipients.length;
  const done = progress.processed === total;
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  function send() {
    if (sending || done || !preview.configured) return;
    setSending(true);
    setError("");
    start(async () => {
      let { processed, accepted } = progress;
      try {
        while (active.current && processed < total) {
          const recipients = preview.recipients.slice(processed, processed + EMAIL_BATCH_SIZE);
          const result = await sendGroupEmail({ audience, recipients, subject, message });
          if (result.accepted === undefined) { setError(result.error); return; }
          processed += recipients.length;
          accepted += result.accepted;
          setProgress({ processed, accepted });
          if (processed < total) await new Promise((resolve) => window.setTimeout(resolve, 600));
        }
      } catch {
        setError("Couldn’t confirm the last batch. Check Resend before continuing.");
      } finally {
        setSending(false);
      }
    });
  }
  return { progress, sending, error, total, done, send };
}

function ReviewedMessage({ audience, preview, subject, message }: ReviewProps) {
  const filters = statuses.filter(([key]) => audience[key] !== "any").map(([key, label]) => `${label}: ${audience[key]}`);
  if (audience.inactive !== "any") filters.unshift(`Inactive ${audience.inactive}+ days`);
  return (
    <>
      <p className="text-sm">From: {ADMIN_EMAIL_FROM} · {audience.kind === "notice" ? "Essential account notice" : "Journey reminder"}</p>
      <p className="text-sm">{filters.join(" · ") || "All users"}</p>
      <AudienceSummary preview={preview} />
      <div className="space-y-3 rounded-xl border border-border p-4 wrap-anywhere">
        <h3 className="font-semibold">{subject.trim()}</h3>
        <EmailBodyPreview message={message} />
        {audience.kind === "reminder" && <p className="text-sm text-muted-foreground">A personal unsubscribe link and Ignite Channel’s postal address will be added.</p>}
      </div>
    </>
  );
}

function GroupReview(props: ReviewProps) {
  const { audience, preview, edit, reset } = props;
  const [confirmed, setConfirmed] = useState(false);
  const { progress, sending, error, total, done, send } = useGroupDelivery(props);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 font-display text-2xl font-semibold">{done ? "Group processed" : "Review group email"}</h2>
      <ReviewedMessage {...props} />
      {!done && <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={confirmed} disabled={sending}
          onChange={(e) => setConfirmed(e.target.checked)} />
        {audience.kind === "notice" ? "This is an essential account notice, not a reminder or promotion." : "This is a journey reminder for subscribers only."}
      </label>}
      <p role="status" className="text-sm">{progress.accepted} accepted by Resend · {progress.processed - progress.accepted} skipped after recheck · {total - progress.processed} remaining</p>
      {!done && <p className="text-sm text-muted-foreground">Each person receives a separate email. Keep this tab open until sending finishes.</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {done ? <Button onClick={reset}>Compose another email</Button> : <>
          {!progress.processed && <Button variant="neutral" disabled={sending} onClick={edit}>Edit</Button>}
          <Button disabled={!confirmed || !preview.configured} isLoading={sending} loadingText="Sending…" onClick={send}>
            {progress.processed ? "Continue sending" : `Send to ${total} ${total === 1 ? "person" : "people"}`}
          </Button>
        </>}
      </div>
    </section>
  );
}
