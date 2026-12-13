"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { verifyBeforeUpdateEmail } from "firebase/auth";
import { MailCheck } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { auth } from "@/firebase/firebaseClient";
import { refreshVerification, sendVerification } from "@/lib/auth/verification-client";
import { useAuthStore } from "@/zustand/useAuthStore";
import { AuthCard, AuthPageShell } from "./AuthCard";

export function VerificationScreen() {
  return (
    <AuthPageShell>
      <AuthCard title="You’re one step away from discovering your Ikigai"
        description="Your answers are saved. Verify your email and we’ll start generating your ideas automatically."
        footer={<ButtonLink fullWidth variant="ghost" href="/ikigai-finder/quick">Review answers</ButtonLink>}>
        <VerificationControls />
      </AuthCard>
    </AuthPageShell>
  );
}

export function VerificationBanner() {
  const uid = useAuthStore((s) => s.authEmailVerified ? "" : s.uid);
  useEffect(() => {
    if (uid) void refreshVerification(uid).catch(() => {});
  }, [uid]);
  if (!uid) return null;
  return (
    <aside className="mx-auto w-full max-w-6xl px-5 pt-5 sm:px-8">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-primary-soft p-5">
        <MailCheck aria-hidden="true" className="size-6 text-primary" />
        <div className="min-w-48 flex-1 text-sm">
          <p className="font-semibold">Verify your email to keep creating</p>
          <p>Your saved results are available. Verify to generate new ideas, insights and images or publish a card.</p>
        </div>
        <VerificationButton />
      </div>
    </aside>
  );
}

export function VerificationButton({ children = "Verify email" }: { children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="h-auto min-h-11 whitespace-normal py-2" onClick={() => setOpen(true)} aria-haspopup="dialog">{children}</Button>
      {open && <VerificationDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export function VerificationDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby={id}
      className="m-auto max-h-[90dvh] w-[min(92vw,28rem)] rounded-2xl bg-card p-6 text-foreground backdrop:bg-foreground/50 sm:p-8">
      <h2 id={id} className="mb-4 text-center font-display text-2xl font-semibold">Verify your email</h2>
      <VerificationControls />
      <Button fullWidth variant="ghost" className="mt-3" onClick={() => dialog.current?.close()}>Cancel</Button>
    </dialog>
  );
}

function useVerificationCheck(uid: string) {
  const [notice, setNotice] = useState("");
  const [checking, setChecking] = useState(false);
  const pending = useRef<Promise<boolean> | null>(null);
  const check = useCallback(async (manual = false) => {
    if (document.hidden) return;
    if (manual) setChecking(true);
    const task = pending.current ??= refreshVerification(uid);
    try {
      if (!(await task) && manual) setNotice("Not verified yet. Open the latest link, then return here.");
    } catch {
      if (manual) setNotice("Couldn’t check your email. If you changed it, sign in again using your new address.");
    } finally {
      if (pending.current === task) pending.current = null;
      if (manual) setChecking(false);
    }
  }, [uid]);

  useEffect(() => {
    const recheck = () => void check();
    recheck();
    const timer = window.setInterval(recheck, 10_000);
    const stop = window.setTimeout(() => window.clearInterval(timer), 180_000);
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [check]);
  return { check, checking, notice, setNotice };
}

function VerificationControls() {
  const uid = useAuthStore((s) => s.uid);
  const email = useAuthStore((s) => s.authEmail);
  const { check, checking, notice, setNotice } = useVerificationCheck(uid);
  const [sending, setSending] = useState(false);
  const [changing, setChanging] = useState(false);
  const [requestedAddress, setRequestedAddress] = useState("");
  const id = useId();

  const send = async (newEmail?: string) => {
    const user = auth.currentUser;
    if (!user || user.uid !== uid) return setNotice("Please sign in again.");
    setSending(true);
    setNotice("");
    try {
      if (newEmail) {
        await verifyBeforeUpdateEmail(user, newEmail);
        setRequestedAddress(newEmail);
        setNotice("Confirm the change in your new inbox. Then sign in with that address if prompted.");
        setChanging(false);
      } else {
        const error = await sendVerification(user);
        setNotice(error ?? "Verification email sent. Check your spam folder if it doesn’t arrive.");
      }
    } catch {
      setNotice("Couldn’t request that change. Check the address or sign in again and retry.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4 text-center text-sm">
      <p>Check <strong className="wrap-anywhere">{requestedAddress || email}</strong> for a verification link. Open it, then return here. If you don’t have one, request a new link below.</p>
      <Button fullWidth isLoading={checking} loadingText="Checking…" disabled={sending} onClick={() => void check(true)}>
        I’ve verified my email
      </Button>
      <div className="flex flex-wrap justify-center">
        <Button size="sm" variant="ghost" disabled={sending || checking} onClick={() => void send(requestedAddress)}>Resend email</Button>
        <Button size="sm" variant="ghost" disabled={sending} aria-expanded={changing}
          onClick={() => setChanging(!changing)}>Change email address</Button>
      </div>
      {changing && (
        <form className="space-y-3 text-left" action={async (form) => {
          const address = String(form.get("email") ?? "").trim();
          if (address && address !== email) await send(address);
          else setNotice("Enter a different address.");
        }}>
          <Input id={id} name="email" type="email" autoComplete="email" required maxLength={254} label="New sign-in email" />
          <Button type="submit" fullWidth variant="neutral" disabled={sending}>Verify new address</Button>
        </form>
      )}
      <p role="status" className="wrap-anywhere text-muted-foreground">{sending ? "Sending…" : notice}</p>
    </div>
  );
}
