"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Link2, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { ADMIN_EMAIL_DOMAIN, ADMIN_EMAIL_FROM, EMAIL_MESSAGE_LIMIT, EMAIL_SUBJECT_LIMIT, IKIGAI_LINK } from "@/constants/adminEmail";
import { useDirectoryRequest } from "@/hooks/use-directory-request";
import { prepareAdminEmail, sendAdminEmail } from "@/lib/adminEmail";
import type { AdminUser, AdminUserPage } from "@/types";
import { renderIkigaiEmail } from "@/utils/ikigaiEmail";

type Recipient = { uid: string; email: string; configured: boolean; published: boolean };

function unavailableReason(user: AdminUser) {
  if (user.state !== "Active") return user.state;
  if (!user.email) return "No email";
  if (!user.emailVerified) return "Unverified email";
  return null;
}

function useRecipient(onSelect: (recipient: Recipient) => void) {
  const [loading, startTransition] = useTransition();
  const [error, setError] = useState("");
  function select(user: AdminUser) {
    startTransition(async () => {
      setError("");
      try {
        const result = await prepareAdminEmail(user.uid);
        if (!result.email) setError(result.error ?? "Couldn’t check the recipient.");
        else if (result.email !== user.email) setError("Email changed. Refresh the user directory before sending.");
        else onSelect({ uid: user.uid, published: user.published, ...result });
      } catch {
        setError("Couldn’t check the recipient. Try again.");
      }
    });
  }
  return { loading, error, select, clearError: () => setError("") };
}

export default function AdminEmail({ user, compact = false }: { user: AdminUser; compact?: boolean }) {
  const [recipient, setRecipient] = useState<Recipient>();
  const { loading, error, select } = useRecipient(setRecipient);
  const reason = unavailableReason(user);
  if (reason) return (
    <p className={compact ? "text-xs text-muted-foreground" : "mb-4 text-sm text-muted-foreground"}>
      {compact ? reason : "Email requires an active account with a verified sign-in address."}
    </p>
  );

  return (
    <div className={compact ? undefined : "mb-4"}>
      <Button size="sm" variant={compact ? "neutral" : "primary"} onClick={() => select(user)}
        aria-label={compact ? `Email ${user.email}` : undefined} aria-haspopup="dialog"
        isLoading={loading} loadingText="Checking…" leftIcon={<Mail className="size-4" aria-hidden="true" />}>
        {compact ? "Email" : "Email user"}
      </Button>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {recipient && <EmailComposer initialRecipient={recipient} onClose={() => setRecipient(undefined)} />}
    </div>
  );
}

function RecipientPicker({ onSelect }: { onSelect: (recipient: Recipient) => void }) {
  const [query, setQuery] = useState("");
  const { loading, error, select, clearError } = useRecipient(onSelect);
  const q = query.trim();
  return (
    <div className="space-y-2">
      <Input label="To" type="search" placeholder="Search by name, email or exact user ID" autoComplete="off"
        maxLength={128} value={query} disabled={loading} onChange={(event) => { clearError(); setQuery(event.target.value); }}
        helperText="Choose one active user with a verified sign-in email." />
      {loading ? <p role="status">Checking email…</p> : q && <Matches key={q} query={q} select={select} />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function Matches({ query, select }: { query: string; select: (user: AdminUser) => void }) {
  const { data, error, retry } = useDirectoryRequest<AdminUserPage>(JSON.stringify({ q: query }), 300);
  if (error) return <p role="alert">{error} <Button variant="neutral" size="sm" onClick={retry}>Retry</Button></p>;
  if (!data) return <p role="status" className="text-sm">Searching users…</p>;
  if (!data.users.length) return <p role="status" className="text-sm">No users found. Try another name or email.</p>;
  const matches = data.users.slice(0, 8);
  return (
    <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border text-sm">
      {matches.map((user) => {
        const reason = unavailableReason(user);
        return (
          <button key={user.uid} type="button" disabled={!!reason} onClick={() => select(user)}
            className="flex w-full flex-wrap items-center justify-between gap-1 px-4 py-3 text-left enabled:hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:text-muted-foreground">
            <span className="wrap-anywhere"><strong className="block">{user.name}</strong>{user.email}</span>
            <span className={reason ? "text-xs" : "font-medium text-primary"}>{reason ?? "Select"}</span>
          </button>
        );
      })}
      {data.matching > matches.length && <p className="p-3">More matches available. Narrow your search.</p>}
    </div>
  );
}

function AddressFields({ recipient, onSelect, canChange }: {
  recipient?: Recipient; onSelect: (recipient?: Recipient) => void; canChange: boolean;
}) {
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm wrap-anywhere">
        <dt className="text-muted-foreground">From</dt><dd>{ADMIN_EMAIL_FROM}</dd>
        {recipient && <>
          <dt className="self-center text-muted-foreground">To</dt>
          <dd className="flex flex-wrap items-center justify-between gap-1">
            {recipient.email}
            {canChange && <Button variant="ghost" size="sm" onClick={() => onSelect()}>Change recipient</Button>}
          </dd>
        </>}
      </dl>
      {!recipient && <RecipientPicker onSelect={onSelect} />}
      {recipient && !recipient.configured && <p role="status" className="rounded-xl bg-muted p-3 text-sm">
        Preview only. Sending from {ADMIN_EMAIL_DOMAIN} is disabled because RESEND_API_KEY is missing in this environment.
      </p>}
    </>
  );
}

function useEmailDelivery() {
  const [sending, startTransition] = useTransition();
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState("");

  function send(recipient: Recipient, subject: string, message: string) {
    if (!recipient.configured || sending || receipt) return;
    const { uid, email } = recipient;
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
  return { sending, receipt, error, send, clear: () => { setReceipt(""); setError(""); } };
}

function ComposerActions({ delivery, recipient, subject, message, review, setReview, close }: {
  delivery: ReturnType<typeof useEmailDelivery>; recipient?: Recipient; subject: string; message: string;
  review: boolean; setReview: (review: boolean) => void; close?: () => void;
}) {
  const { sending, receipt, error, send, clear } = delivery;
  if (receipt) return null;
  return (
    <>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {review && recipient ? (
          <>
            {recipient.configured && <p className="mb-2 w-full text-sm text-muted-foreground">
              Resend sends identical messages to this address only once in 24 hours.
            </p>}
            <Button variant="neutral" disabled={sending} onClick={() => { setReview(false); clear(); }}>Edit</Button>
            <Button disabled={!recipient.configured} isLoading={sending} loadingText="Sending…" onClick={() => send(recipient, subject, message)}>Send email</Button>
          </>
        ) : (
          <Button disabled={!recipient || !subject.trim() || !message.trim()} onClick={() => setReview(true)}>Review email</Button>
        )}
        {close && <Button variant="ghost" disabled={sending} onClick={close}>Cancel</Button>}
      </div>
    </>
  );
}

export function EmailFields({ subject, message, setSubject, setMessage }: {
  subject: string; message: string; setSubject: (value: string) => void; setMessage: (value: string) => void;
}) {
  const withLink = `${message.trimEnd()}${message.trim() ? "\n\n" : ""}View your ikigai: ${IKIGAI_LINK}`;
  const inserted = message.includes(IKIGAI_LINK);
  return (
    <>
      <Input label="Subject" required maxLength={EMAIL_SUBJECT_LIMIT} value={subject} onChange={(e) => setSubject(e.target.value)} />
      <Textarea label="Message" required rows={7} className="min-h-40 max-h-80" maxLength={EMAIL_MESSAGE_LIMIT} value={message}
        helperText="Plain text only. Replies go to the sender." onChange={(e) => setMessage(e.target.value)} />
      <div className="space-y-2">
        <Button variant="neutral" size="sm" leftIcon={<Link2 className="size-4" aria-hidden="true" />}
          disabled={inserted || withLink.length > EMAIL_MESSAGE_LIMIT} onClick={() => setMessage(withLink)}>
          {inserted ? "Ikigai link inserted" : "Insert Ikigai link"}
        </Button>
        <p className="text-sm text-muted-foreground">
          {!inserted && withLink.length > EMAIL_MESSAGE_LIMIT ? "Shorten the message to add a link."
            : "Opens each recipient’s published card, or their own Ikigai after sign-in. This never publishes a card."}
        </p>
      </div>
    </>
  );
}

export function EmailBodyPreview({ message, recipient }: { message: string; recipient?: Recipient }) {
  const text = recipient
    ? renderIkigaiEmail(message.trim(), recipient.uid, recipient.published)
    : message.trim().replaceAll(IKIGAI_LINK, "[each recipient’s Ikigai link]");
  return (
    <>
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{text}</p>
      {message.includes(IKIGAI_LINK) && <p className="text-sm text-muted-foreground">
        Links are personalized at send time. Published cards open directly. Everyone else gets a sign-in link to their own card or dashboard.
      </p>}
    </>
  );
}

export function EmailComposer({ initialRecipient, onClose }: {
  initialRecipient?: Recipient; onClose?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [recipient, setRecipient] = useState(initialRecipient);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [review, setReview] = useState(false);
  const delivery = useEmailDelivery();
  const { sending, receipt, clear } = delivery;
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (review) {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "nearest" });
    }
  }, [review, receipt]);

  function reset() {
    if (onClose) return dialog.current?.close();
    setRecipient(undefined);
    setSubject("");
    setMessage("");
    setReview(false);
    clear();
  }

  const content = (
    <>
      {(onClose || review) && <h2 ref={heading} tabIndex={-1} id="email-heading" className="scroll-mt-24 font-display text-2xl font-semibold">
        {receipt ? "Email accepted" : review ? "Review email" : "Transactional email"}
      </h2>}
      <AddressFields recipient={recipient} onSelect={setRecipient} canChange={!onClose && !review} />
      {receipt ? (
        <>
          <p role="status" className="text-sm wrap-anywhere">Resend accepted this email for delivery. Message ID: {receipt}</p>
          <Button variant="neutral" onClick={reset}>{onClose ? "Done" : "Compose another email"}</Button>
        </>
      ) : review ? (
        <div className="space-y-3 rounded-xl border border-border p-4 wrap-anywhere">
          <h3 className="font-semibold">{subject.trim()}</h3>
          <EmailBodyPreview message={message} recipient={recipient} />
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">For account updates and support only. Don’t include marketing, private reflections or sign-in credentials.</p>
          <EmailFields subject={subject} message={message} setSubject={setSubject} setMessage={setMessage} />
        </>
      )}
      <ComposerActions delivery={delivery} recipient={recipient} subject={subject} message={message}
        review={review} setReview={setReview} close={onClose ? reset : undefined} />
    </>
  );

  if (!onClose) return <section className="max-w-3xl space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">{content}</section>;
  return (
    <dialog ref={dialog} onClose={(event) => { event.stopPropagation(); onClose(); }}
      onCancel={(event) => { if (sending) event.preventDefault(); }}
      aria-labelledby="email-heading"
      className="m-auto max-h-[90dvh] w-[min(94vw,36rem)] space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-foreground/50 sm:p-6">
      {content}
    </dialog>
  );
}
