"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { fieldClasses } from "@/components/ui/styles";
import { useDirectoryRequest } from "@/hooks/use-directory-request";
import type { AdminUser, AdminUserDetail, AdminUserPage } from "@/types";
import { cardFormats } from "../cardFormats";
import { ReminderReview, UserEmailAction } from "./VerificationReminders";
import { verificationStatus, verificationSummary, type DirectoryUser } from "./verificationRecipients";

const defaults = { source: "auth", q: "", sort: "signup-desc", complete: "any", published: "any", verified: "any", format: "all" };
const choices = { any: "Any", yes: "Yes", no: "No" };
const filters = [
  ["source", "Directory", { auth: "Registered users", orphan: "Missing Auth account" }],
  ["sort", "Sort by", {
    "signup-desc": "Newest sign-up", "signup-asc": "Oldest sign-up",
    "login-desc": "Latest login", "login-asc": "Earliest login",
  }],
  ["verified", "Sign-in email", { any: "Any", yes: "Verified", no: "Unverified" }],
  ["complete", "Complete", choices],
  ["published", "Published", choices],
  ["format", "Card format", cardFormats],
] as const;
const formatLocalTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format;
const date = (ms: number | null) => ms === null ? "Unknown" : formatLocalTime(ms);

export default function UserDirectory() {
  const [query, setQuery] = useState(defaults);
  const [history, setHistory] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(false);
  const [revision, setRevision] = useState(0);
  const resetPage = (next: typeof defaults, force = false) => {
    setQuery(next);
    setHistory([]);
    setRefresh(force);
    setRevision((n) => n + 1);
  };
  const params = JSON.stringify({ ...query, cursor: history.at(-1), refresh });
  return (
    <>
      <div className="rounded-2xl border border-border bg-card p-5">
        <label className="block text-sm font-medium">
          Find a user
          <input type="search" autoComplete="off" maxLength={128} value={query.q}
            className={`${fieldClasses} mt-1 h-11`} placeholder="Name, email or exact UID"
            onChange={(event) => resetPage({ ...query, q: event.target.value })} />
        </label>
        <div className="my-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-[2fr_2fr_1.6fr_1.2fr_1.2fr_1.6fr]">
          {filters.map(([key, label, options]) => (
            <label key={key} className="text-sm font-medium">
              {label}
              <select className={`${fieldClasses} mt-1 h-11`} value={query[key]} disabled={key === "verified" && query.source === "orphan"}
                onChange={(event) => {
                  const next = { ...query, [key]: event.target.value };
                  if (next.source === "orphan") next.verified = "any";
                  resetPage(next);
                }}>
                {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => resetPage(query, true)}>Refresh users</Button>
          <Button size="sm" variant="neutral" onClick={() => resetPage(defaults)}>Reset view</Button>
        </div>
        <details className="mt-4 text-sm text-muted-foreground">
          <summary className="cursor-pointer font-medium">Filter help</summary>
          <p className="mt-2">Search by the beginning of a name, name word or email, or by exact UID. Registered users include people who haven’t started. Missing Auth account shows saved user records without a matching sign-in account.</p>
          <p className="mt-2">Verification counts include disabled accounts but exclude missing accounts and users without a valid sign-in email. Only active users with unverified sign-in emails can receive verification reminders. Review one person or the current page of up to 100 users.</p>
          <p className="mt-2">Complete means a chosen statement and a saved card. Published means a public page with a saved card, regardless of gallery approval. Choosing a specific format excludes users without saved cards. All filters apply together. Unknown dates sort last.</p>
        </details>
      </div>
      <Results key={`${revision}:${history.length}`} params={params} page={history.length + 1} registered={query.source === "auth"}
        onPage={(cursor) => {
          setRefresh(false);
          setHistory(cursor ? [...history, cursor] : history.slice(0, -1));
        }} />
    </>
  );
}

function Results({ params, page, registered, onPage }: {
  params: string; page: number; registered: boolean; onPage: (cursor?: string) => void;
}) {
  const { data, error, retry } = useDirectoryRequest<AdminUserPage>(params, 300);
  const [selected, setSelected] = useState<string>();
  if (error) return <p role="alert" className="mt-6">{error} <Button onClick={retry}>Retry</Button></p>;
  if (!data) return <p role="status" className="mt-6">Loading users…</p>;
  return (
    <>
      <div className="my-5 flex flex-wrap justify-between gap-2 text-sm" role="status">
        <p>{data.total} total · {data.matching} matching · {data.users.length} shown</p>
        <p className="text-muted-foreground">Last synced: {date(data.synced)}</p>
      </div>
      {data.stale && <p role="alert" className="mb-4 text-destructive">Sync failed. Showing previously synced records.</p>}
      {registered && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-4 text-sm">
          <div>
            <p className="font-medium">{verificationSummary(data.verification)}</p>
            <p className="text-muted-foreground">All pages matching the other filters, before filtering by sign-in email.</p>
          </div>
          <ReminderReview users={data.users} page={page} />
        </div>
      )}
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {!data.users.length && <p className="p-5">No users in this view.</p>}
        {data.users.map((user) => (
          <div key={user.uid} className="flex flex-col sm:flex-row sm:items-center">
            <button type="button" onClick={() => setSelected(user.uid)} aria-haspopup="dialog"
              className="grid min-w-0 grow gap-3 p-5 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:grid-cols-[2fr_2fr_1fr] md:items-center">
              <span className="wrap-anywhere">
                <strong className="block">{user.name}</strong>
                {user.email}
                <span className={`block text-xs font-medium ${user.emailVerified ? "text-success" : "text-muted-foreground"}`}>
                  {verificationStatus(user)}{user.state === "Disabled" && " · Disabled"}
                </span>
                <span className="block text-xs text-muted-foreground">{user.uid}</span>
              </span>
              <span className="text-muted-foreground">
                Joined: {date(user.signup)}<br />Last login: {date(user.login)}
              </span>
              <Progress user={user} />
            </button>
            <div className="px-5 pb-4 empty:pb-0 sm:w-48 sm:shrink-0 sm:pb-0">
              <UserEmailAction user={user} compact />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 flex items-center justify-between gap-2">
        <Button variant="neutral" disabled={page === 1} onClick={() => onPage()}>Previous</Button>
        <span className="text-sm">Page {page}</span>
        <Button variant="neutral" disabled={!data.next} onClick={() => onPage(data.next ?? undefined)}>Next</Button>
      </div>
      {selected && <UserDialog uid={selected} onClose={() => setSelected(undefined)} />}
    </>
  );
}

function Progress({ user }: { user: AdminUser }) {
  return (
    <span className="text-sm">
      <span className="block">{user.statementSaved && user.imageSaved ? "Complete" : "Incomplete"}</span>
      <span className={user.published ? "font-medium text-success" : "text-muted-foreground"}>
        {user.published ? "Published" : "Not published"}
      </span>
      {user.cardFormat && <span className="block">{cardFormats[user.cardFormat]}</span>}
    </span>
  );
}

function UserDialog({ uid, onClose }: { uid: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { data, error, retry } = useDirectoryRequest<AdminUserDetail & DirectoryUser>(JSON.stringify({ uid }));
  const [failed, setFailed] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="user-heading"
      className="m-auto max-h-[90dvh] w-[min(92vw,38rem)] overflow-y-auto rounded-2xl bg-card p-6 text-foreground backdrop:bg-foreground/50">
      <div className="mb-5 flex items-start justify-between gap-3">
        <h2 className="font-display text-2xl wrap-anywhere" id="user-heading">{data?.name ?? "Account details"}</h2>
        <Button size="sm" variant="neutral" onClick={() => dialog.current?.close()}>Close</Button>
      </div>
      {error && <p role="alert">{error} <Button onClick={retry}>Retry</Button></p>}
      {!error && !data && <p role="status">Loading account…</p>}
      {data && (
        <>
          <UserEmailAction user={data} />
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {Object.entries({
              UID: uid, Status: data.state, Email: data.email,
              Verification: verificationStatus(data),
              Providers: data.providers.join(", "), Joined: date(data.signup), "Last login": date(data.login),
              Title: data.title, Organization: data.organization, Location: data.location, Contact: data.contactEmail,
            }).map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt><dd className="wrap-anywhere">{value || "—"}</dd>
              </div>
            ))}
          </dl>
          <section className="mt-6 space-y-3 border-t border-border pt-5">
            <h3 className="font-semibold">Ikigai</h3>
            <Progress user={data} />
            <p className="wrap-anywhere">{data.statement || "No statement selected."}</p>
            {data.preview && !failed ? (
              <Image src={data.preview} unoptimized width={720} height={720} alt="Saved ikigai card"
                onError={() => setFailed(true)} className="h-auto w-full rounded-xl" />
            ) : <p className="text-sm text-muted-foreground">{data.imageSaved ? "Preview unavailable." : "No saved card."}</p>}
            {data.published && <ButtonLink href={`/ikigai/${encodeURIComponent(uid)}`} prefetch={false}>View published page</ButtonLink>}
          </section>
        </>
      )}
    </dialog>
  );
}
