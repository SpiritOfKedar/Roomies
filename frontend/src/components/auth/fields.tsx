'use client';

import { AnimatePresence, motion } from 'motion/react';
import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';

export const EASE = [0.22, 1, 0.36, 1] as const;

/** A row that folds open and shut (the rows one mode has and the other has not). */
export function Fold({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          className="ra-fold"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1, transition: { height: { duration: 0.42, ease: EASE }, opacity: { duration: 0.24, delay: 0.12 } } }}
          exit={{ height: 0, opacity: 0, transition: { height: { duration: 0.36, ease: EASE }, opacity: { duration: 0.14 } } }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** An error under a field that slides in when it appears. */
export function FieldMsg({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <motion.p
      id={id}
      role="alert"
      className="ra-msg"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: EASE }}
    >
      {children}
    </motion.p>
  );
}

type FieldProps = {
  id: string;
  label: ReactNode;
  /** something at the right of the label, such as a link */
  extra?: ReactNode;
  /** shown under the field; may hold a link (e.g. "Sign in instead") */
  error?: ReactNode;
  children: ReactNode;
  after?: ReactNode;
};

export function Field({ id, label, extra, error, children, after }: FieldProps) {
  return (
    <div className="ra-field">
      <div className="ra-label">
        <label htmlFor={id}>{label}</label>
        {extra}
      </div>
      {children}
      {after}
      {error && <FieldMsg id={`${id}-error`}>{error}</FieldMsg>}
    </div>
  );
}

const Mail = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3.5 6.5 8.5 6 8.5-6" />
  </svg>
);
const Person = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20.5c.9-3.6 3.9-5.5 7.5-5.5s6.6 1.9 7.5 5.5" />
  </svg>
);
const Check = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
const ICONS = { mail: Mail, person: Person, check: Check };

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  icon?: keyof typeof ICONS;
  invalid?: boolean;
  ok?: boolean;
};

type TextInputProps = InputProps & {
  /** being checked by the server: a small ring where the tick will land (only if the answer is slow) */
  busy?: boolean;
  /** what a screen reader hears when `ok` turns on, e.g. "Email is available" */
  okLabel?: string;
};

/**
 * A text input with an optional glyph at its right. With `ok` and an icon, a tick sits just left of the glyph,
 * as on the password-again field, so a passing check adds nothing under the field and the form does not move.
 */
export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { icon, invalid, ok, busy, okLabel, className, ...rest },
  ref,
) {
  const tick = ok && icon && icon !== 'check';
  return (
    <div className="ra-control">
      <input
        ref={ref}
        className={`ra-input${icon ? ' ra-input--icon' : ''}${className ? ` ${className}` : ''}`}
        aria-invalid={invalid || undefined}
        aria-busy={busy || undefined}
        data-ok={ok ? '' : undefined}
        data-busy={busy ? '' : undefined}
        {...rest}
      />
      {tick && <span className="ra-icon ra-icon--ok">{Check}</span>}
      {busy && !ok && <span className="ra-icon ra-icon--busy"><span className="ra-spin" /></span>}
      {icon && <span className={`ra-icon${icon === 'check' ? ' ra-icon--ok' : ''}`}>{ICONS[icon]}</span>}
      {okLabel && <span className="ra-sr" aria-live="polite">{ok ? okLabel : ''}</span>}
    </div>
  );
});

/**
 * A password input with its own show / hide button. `ok` (the password again, matching) adds a tick inside the
 * field instead of a line under it, so the form does not grow as you type; a screen reader hears "Passwords match".
 */
type PasswordProps = Omit<InputProps, 'icon' | 'type'> & {
  /** rate the password as it is typed: four segments along the field's foot (see StrengthWord for the word) */
  meter?: boolean;
};

export const PasswordInput = forwardRef<HTMLInputElement, PasswordProps>(function PasswordInput({ invalid, ok, meter, ...rest }, ref) {
  const [shown, setShown] = useState(false);
  const level = meter ? strengthOf(String(rest.value ?? '')).level : 0;
  return (
    <div className="ra-control">
      <input
        ref={ref}
        className="ra-input ra-input--icon"
        type={shown ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        data-ok={ok ? '' : undefined}
        {...rest}
      />
      {meter !== undefined && (
        <span className="ra-meter" data-level={level} aria-hidden="true"><i /><i /><i /><i /></span>
      )}
      {ok && <span className="ra-icon ra-icon--ok">{Check}</span>}
      {ok !== undefined && <span className="ra-sr" aria-live="polite">{ok ? 'Passwords match' : ''}</span>}
      <button
        type="button"
        className="ra-icon ra-eye"
        aria-pressed={shown}
        aria-label={shown ? 'Hide password' : 'Show password'}
        onClick={() => setShown((s) => !s)}
      >
        <svg className="ra-eye__on" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <svg className="ra-eye__off" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9.9 5.7A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.5 7.1C3.9 8.8 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.6 4.6-1.4" />
          <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
        </svg>
      </button>
    </div>
  );
});

export const Arrow = (
  <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6h8" /><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
);

/** The form's main button: the landing's block button at full width. */
export function SubmitButton({ loading, busy, children }: { loading: boolean; busy: string; children: ReactNode }) {
  return (
    <button className="btn btn--primary ra-submit" type="submit" disabled={loading}>
      <span className="ra-submit__label">
        {loading ? <><span className="ra-spin" aria-hidden="true" />{busy}</> : <>{children}{Arrow}</>}
      </span>
    </button>
  );
}

/** How hard a password is to guess, as four steps. The server asks only for 8 characters; the rest is advice. */
export function strengthOf(pw: string): { level: 0 | 1 | 2 | 3 | 4; text: string } {
  if (!pw) return { level: 0, text: '' };
  if (pw.length < 8) {
    const left = 8 - pw.length;
    return { level: 1, text: `${left} more character${left === 1 ? '' : 's'}` };
  }
  let points = 1;
  if (pw.length >= 12) points++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) points++;
  if (/\d/.test(pw)) points++;
  if (/[^A-Za-z0-9]/.test(pw)) points++;
  const level = Math.min(4, points) as 1 | 2 | 3 | 4;
  const text = ['', 'Weak · add a number or symbol', 'Fair', 'Good', 'Strong'][level];
  return { level, text };
}

/**
 * The strength in a word, at the right of the password's label (pass it as Field's `extra`). With the segments
 * inside the field, rating the password costs no height: the form never grows or jumps while you type.
 */
export function StrengthWord({ password, id }: { password: string; id?: string }) {
  const s = strengthOf(password);
  return (
    <span id={id} className="ra-strength" data-level={s.level} aria-live="polite">
      {s.text}
    </span>
  );
}
