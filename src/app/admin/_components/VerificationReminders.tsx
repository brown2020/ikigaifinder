"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { VERIFICATION_SUBJECT } from "@/constants/adminEmail";
import { sendVerificationReminders } from "@/lib/verificationEmail";
import AdminEmail from "./AdminEmail";
import { verificationRecipients, type DirectoryUser } from "./verificationRecipients";

type Recipients = ReturnType<typeof verificationRecipients>;

export function UserEmailAction({ user, compact }: { user: DirectoryUser; compact?: boolean }) {
  if (user.state !== "Active" || !user.signInEmail) return null;
  if (user.emailVerified) return <AdminEmail user={user} compact={compact} />;
  return <ReminderReview users={[user]} />;
}

export function ReminderReview({ users, page }: { users: DirectoryUser[]; page?: number }) {
  const [review, setReview] = useState<Recipients>();
  const recipients = verificationRecipients(users);
  if (!recipients.length) return null;
  return (
    <>
      <Button size="sm" variant="neutral" aria-haspopup="dialog" className="h-auto min-h-9 py-2 whitespace-normal"
        aria-label={page ? undefined : `Review reminder to verify ${recipients[0].expectedEmail}`}
        onClick={() => setReview(recipients)}>
        {page ? `Review verification reminders for this page (${recipients.length})` : "Review reminder"}
      </Button>
      {review && <ReminderDialog recipients={review} page={page} onClose={() => setReview(undefined)} />}
    </>
  );
}

function ReminderDialog({ recipients, page, onClose }: { recipients: Recipients; page?: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sending, startTransition] = useTransition();
  const [result, setResult] = useState<Awaited<ReturnType<typeof sendVerificationReminders>>>();
  const count = recipients.length;
  useEffect(() => { dialog.current?.showModal(); }, []);

  function confirm() {
    if (sending || result) return;
    startTransition(async () => {
      try {
        setResult(await sendVerificationReminders(recipients));
      } catch {
        setResult({ error: "Couldn’t confirm delivery. Check the email provider before sending again." });
      }
    });
  }

  return (
    <dialog ref={dialog} aria-labelledby="reminder-heading"
      onCancel={(event) => { if (sending) event.preventDefault(); }}
      onClose={(event) => { event.stopPropagation(); onClose(); }}
      className="m-auto max-h-[90dvh] w-[min(94vw,36rem)] space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-foreground/50 sm:p-6">
      <h2 id="reminder-heading" className="font-display text-2xl font-semibold">
        {result ? "Verification reminder results" : "Review verification reminders"}
      </h2>
      <p className="text-sm">
        {page ? `Page ${page} only · ` : ""}{count} {count === 1 ? "recipient" : "recipients"}
      </p>
      <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border px-4 text-sm wrap-anywhere">
        {recipients.map(({ uid, expectedEmail }) => <li key={uid} className="py-2">{expectedEmail}</li>)}
      </ul>
      {result ? (
        <>
          {"error" in result ? <p role="alert" className="text-destructive">{result.error}</p> : (
            <p role="status">{result.accepted} accepted for delivery · {result.skipped} skipped · {result.failed} failed</p>
          )}
          <Button variant="neutral" onClick={() => dialog.current?.close()}>Done</Button>
        </>
      ) : (
        <>
          <p className="text-sm font-medium">Subject: {VERIFICATION_SUBJECT}</p>
          <p className="text-sm text-muted-foreground">
            Each person will receive a separate email with their own verification link.
            Only active accounts with the same unverified sign-in email at send time are eligible.
            We skip accounts that already received a verification request in the last minute
            or had an admin reminder attempted in the last 24 hours.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="neutral" disabled={sending} onClick={() => dialog.current?.close()}>Cancel</Button>
            <Button isLoading={sending} loadingText="Sending…" onClick={confirm}>
              Send {count} {count === 1 ? "reminder" : "reminders"}
            </Button>
          </div>
        </>
      )}
    </dialog>
  );
}
