"use client";

import { useEffect, useState } from "react";

export function useDirectoryRequest<T>(body: string, delay = 0) {
  const [result, setResult] = useState<{ data?: T; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/admin/users", {
          method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" }, body,
        });
        if (controller.signal.aborted) return;
        if (response.status === 403) {
          window.location.replace("/");
          return;
        }
        if (!response.ok) throw new Error();
        const data: T = await response.json();
        if (!controller.signal.aborted) setResult({ data });
      } catch {
        if (!controller.signal.aborted) setResult({ error: "Couldn’t load these records. Try again or refresh users." });
      }
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [body, delay, attempt]);
  return { ...result, retry: () => { setResult({}); setAttempt((n) => n + 1); } };
}
