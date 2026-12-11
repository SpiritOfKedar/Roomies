'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { authApi } from '@/lib/endpoints';

export type EmailAvailability = 'idle' | 'checking' | 'available' | 'taken';

/**
 * Worth asking the server about: a whole address with a top-level domain of two letters or more, so typing
 * "jane@gmail.c" on the way to ".com" sends nothing. The server's own rule still decides on sign-up.
 */
const CHECKABLE = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/;

/** Long enough that steady typing sends nothing, short enough that the answer feels immediate. */
const DEBOUNCE_MS = 300;

/**
 * Answers already given in this page load (normalized email → available). Re-typing an address, or switching to
 * Sign in and back, shows the answer at once without a request. The server checks again on sign-up, so an
 * address someone else takes meanwhile is still refused, and that refusal is written back here (markTaken).
 */
const known = new Map<string, boolean>();

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Whether an email can still be used to sign up, asked of the server while it is typed.
 *
 * At most one request is in flight: a new keystroke cancels the pending one, and an answer that arrives for an
 * address no longer in the field is dropped. If the check fails (offline, rate limited) the status stays idle:
 * the hint is a convenience, and the server enforces the rule on sign-up.
 */
export function useEmailAvailability(email: string, enabled: boolean) {
  const key = normalize(email);
  const checkable = enabled && key.length <= 255 && CHECKABLE.test(key);
  const hit = checkable ? known.get(key) : undefined;

  const [checking, setChecking] = useState<string | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const runNow = useRef<(() => void) | null>(null);

  useEffect(() => {
    runNow.current = null;
    if (!checkable || known.has(key)) return;

    const ctrl = new AbortController();
    let started = false;
    const run = () => {
      if (started) return;
      started = true;
      clearTimeout(timer);
      setChecking(key);
      authApi
        .emailAvailable(key, ctrl.signal)
        .then(({ data }) => { known.set(key, data.data.available); })
        .catch(() => { /* idle: the hint is optional, sign-up still checks */ })
        .finally(() => {
          if (!ctrl.signal.aborted) setChecking((c) => (c === key ? null : c));
        });
    };
    const timer = setTimeout(run, DEBOUNCE_MS);
    runNow.current = run;

    return () => {
      clearTimeout(timer);
      ctrl.abort();
      runNow.current = null;
      if (started) setChecking((c) => (c === key ? null : c));
    };
  }, [key, checkable]);

  /** Skip the rest of the wait, e.g. when the field loses focus. */
  const flush = useCallback(() => runNow.current?.(), []);

  /** The server refused this email on sign-up: remember it, so the field says so. */
  const markTaken = useCallback((value: string) => {
    known.set(normalize(value), false);
    rerender();
  }, []);

  let status: EmailAvailability = 'idle';
  if (hit !== undefined) status = hit ? 'available' : 'taken';
  else if (checkable && checking === key) status = 'checking';

  return { status, flush, markTaken };
}
