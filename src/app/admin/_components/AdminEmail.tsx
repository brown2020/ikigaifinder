"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import {
  ADMIN_EMAIL_DOMAIN, ADMIN_EMAIL_FROM, ADMIN_EMAIL_REPLY_TO, EMAIL_MESSAGE_LIMIT, EMAIL_SUBJECT_LIMIT,
} from "@/constants/adminEmail";
import { prepareAdminEmail, sendAdminEmail } from "@/lib/adminEmail";
import type { AdminUserDetail } from "@/types";

export default function AdminEmail({ user }: { user: AdminUserDetail }) {
  const [loading, startTransition] = useTransition();
  const [recipient, setRecipient] = useState<{ email: string; configured: boolean }>();
  const [error, setError] = useState("");

  if (user.state !== "Active" || !user.emailVerified || !user.email) {
    return <p className="mb-4 text-sm text-muted-foreground">Email requires an active account with a verified sign-in address.</p>;
  }

  function open() {
    startTransition(async () => {
      setError("");
      try {
        const result = await prepareAdminEmail(user.uid);
        if (result.email) setRecipient(result);
        else setError(result.error ?? "Couldn’t check the recipient.");
      } catch {
        setError("Couldn’t check the recipient. Try again.");
      }
    });
  }

  return (
    <div className="mb-4">
      <Button size="sm" onClick={open} isLoading={loading} loadingText="Checking email…" leftIcon={<Mail className="size-4" />}>
        Email user
      </Button>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {recipient && <Composer uid={user.uid} {...recipient} onClose={() => setRecipient(undefined)} />}
    </div>
  );
}

function Composer({ uid, email, configured, onClose }: {
  uid: string; email: string; configured: boolean; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [review, setReview] = useState(false);
  const [sending, startTransition] = useTransition();
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);

  function send() {
    if (!review || !configured || sending || receipt) return;
    startTransition(async () => {
      setError("");
      try {
        const result = await sendAdminEmail({ uid, expectedEmail: email, subject, message });
        if (result.id) setReceipt(result.id);
        else setError(result.error ?? "Couldn’t confirm the send.");
      } catch {
        setError("Couldn’t confirm the send. Check Resend before changing the message.");
      }
    });
  }

  return (
    <dialog ref={dialog} onClose={(event) => { event.stopPropagation(); onClose(); }}
      onCancel={(event) => { if (sending) event.preventDefault(); }}
      aria-labelledby="email-heading"
      className="m-auto max-h-[90dvh] w-[min(94vw,36rem)] space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-foreground/50 sm:p-6">
      <h2 id="email-heading" className="font-display text-2xl font-semibold">
        {receipt ? "Email accepted" : review ? "Review email" : "Transactional email"}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm wrap-anywhere">
        <dt className="text-muted-foreground">From</dt><dd>{ADMIN_EMAIL_FROM}</dd>
        <dt className="text-muted-foreground">Reply-To</dt><dd>{ADMIN_EMAIL_REPLY_TO}</dd>
        <dt className="text-muted-foreground">To</dt><dd>{email}</dd>
      </dl>
      {!configured && <p role="status" className="rounded-xl bg-muted p-3 text-sm">
        Preview only. Verify {ADMIN_EMAIL_DOMAIN} in Resend, set RESEND_API_KEY in Vercel and redeploy to enable sending.
      </p>}
      {receipt ? (
        <p role="status" className="text-sm wrap-anywhere">Resend accepted this email for delivery. Message ID: {receipt}</p>
      ) : review ? (
        <div className="space-y-3 rounded-xl border border-border p-4 wrap-anywhere">
          <h3 className="font-semibold">{subject.trim()}</h3>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.trim()}</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">For account updates and support only. Don’t include marketing, private reflections or sign-in credentials.</p>
          <Input label="Subject" required maxLength={EMAIL_SUBJECT_LIMIT} value={subject} onChange={(e) => setSubject(e.target.value)} />
          <Textarea label="Message" required rows={7} className="min-h-40 max-h-80" maxLength={EMAIL_MESSAGE_LIMIT} value={message}
            helperText="Plain text only." onChange={(e) => setMessage(e.target.value)} />
        </>
      )}
      {review && !receipt && configured && <p className="text-sm text-muted-foreground">
        Resend sends identical messages to this address only once in 24 hours.
      </p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {!review && <Button disabled={!subject.trim() || !message.trim()} onClick={() => {
          dialog.current?.scrollTo({ top: 0 });
          setReview(true);
        }}>Review email</Button>}
        {review && !receipt && (
          <>
            <Button variant="neutral" disabled={sending} onClick={() => { setReview(false); setError(""); }}>Edit</Button>
            <Button disabled={!configured} isLoading={sending} loadingText="Sending…" onClick={send}>Send email</Button>
          </>
        )}
        <Button variant="ghost" disabled={sending} onClick={() => dialog.current?.close()}>{receipt ? "Done" : "Cancel"}</Button>
      </div>
    </dialog>
  );
}
