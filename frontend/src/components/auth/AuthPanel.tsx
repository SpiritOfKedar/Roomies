'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { useAuth } from '@/hooks/useAuth';
import { getApiErrorMessage, isConflictError } from '@/lib/api-error';
import AuthShell from './AuthShell';
import { Arrow, EASE, Field, Fold, PasswordInput, StrengthWord, TextInput } from './fields';
import { AUTH_HREF, modeOf, useAuthSwitch, type AuthMode } from './useAuthSwitch';
import { useEmailAvailability } from './useEmailAvailability';

const COPY = {
  login: {
    tape: 'Welcome back',
    submit: 'Sign in',
    busy: 'Signing in…',
    title: 'Sign in · Roomies',
  },
  register: {
    tape: 'Join Roomies',
    submit: 'Create account',
    busy: 'Creating account…',
    title: 'Create account · Roomies',
  },
} as const;

type Key = 'name' | 'email' | 'password' | 'confirm';
type Errors = Partial<Record<Key, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * /login and /register: one form in two modes, chosen by the URL. Switching (the tabs or the nav) changes the
 * URL in place, so the form morphs instead of the page being swapped: the ink block slides across the tabs, the
 * rows only sign-up has (name, the password again) fold open while "remember me" folds away, and what you
 * typed stays. The tabs are the only switch in the card, so there is no second "Already have an account?" line.
 */
export default function AuthPanel() {
  const pathname = usePathname();
  const mode = modeOf(pathname);
  const isRegister = mode === 'register';
  const c = COPY[mode];
  const go = useAuthSwitch();
  const router = useRouter();
  const { login, register, loginWithGoogle } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [confirmSeen, setConfirmSeen] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [bothBad, setBothBad] = useState(false);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Partial<Record<Key, HTMLInputElement | null>>>({});
  // signing up: is this email still free? asked as it is typed (see useEmailAvailability)
  const emailCheck = useEmailAvailability(email, isRegister);
  const emailTaken = emailCheck.status === 'taken';

  // a new mode starts clean (the values stay), and the tab says where you are
  useEffect(() => {
    setErrors({});
    setFormError(null);
    setBothBad(false);
    document.title = c.title;
  }, [mode, c.title]);

  const edit = (key: Key, set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
    if (formError || bothBad) { setFormError(null); setBothBad(false); }
  };

  const validate = (): Errors => {
    const next: Errors = {};
    if (isRegister && !name.trim()) next.name = 'Enter your name';
    if (!email.trim()) next.email = 'Enter your email';
    else if (!EMAIL.test(email.trim())) next.email = 'Enter an email like name@domain.com';
    if (!password) next.password = isRegister ? 'Choose a password' : 'Enter your password';
    else if (isRegister && password.length < 8) next.password = 'Use at least 8 characters';
    if (isRegister) {
      if (!confirm) next.confirm = 'Type your password again';
      else if (confirm !== password) next.confirm = 'Passwords don’t match';
    }
    return next;
  };

  // the server's message goes under the field it is about, or over the form
  const showServerError = (message: string) => {
    const lower = message.toLowerCase();
    if (lower.includes('email and password')) { setFormError(message); setBothBad(true); }
    else if (lower.includes('password')) setErrors({ password: message });
    else if (lower.includes('email')) setErrors({ email: message });
    else if (isRegister && lower.includes('name')) setErrors({ name: message });
    else setFormError(message);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validate();
    setFormError(null);
    setBothBad(false);
    setErrors(found);
    if (isRegister) setConfirmSeen(true);
    // an email already known to be taken stops the form here, without a request
    const first = (['name', 'email', 'password', 'confirm'] as Key[]).find((k) => found[k] || (k === 'email' && emailTaken));
    if (first) { refs.current[first]?.focus(); return; }

    setLoading(true);
    try {
      if (isRegister) {
        await register(name.trim(), email.trim(), password);
        emailCheck.markTaken(email); // it is now, should this tab sign up again
      } else await login(email.trim(), password);
      router.push('/dashboard');
    } catch (err: unknown) {
      if (isRegister && isConflictError(err)) {
        // taken since the live check (or it never ran): show the same line, with its way to sign in
        emailCheck.markTaken(email);
        refs.current.email?.focus();
      } else {
        showServerError(getApiErrorMessage(err, isRegister ? 'Registration failed. Please try again.' : 'Login failed. Please try again.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async (idToken: string) => {
    setLoading(true);
    setErrors({});
    setFormError(null);
    try {
      await loginWithGoogle(idToken);
      router.push('/dashboard');
    } catch (err: unknown) {
      setFormError(getApiErrorMessage(err, 'Google sign-in failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  // the password again: a tick once it matches. While you type it complains only once you go off the password;
  // after you leave the field (or send the form) any difference shows
  const matches = isRegister && confirm.length > 0 && confirm === password;
  const mismatch = isRegister && confirm.length > 0 && confirm !== password && (confirmSeen || !password.startsWith(confirm));
  const confirmError = errors.confirm ?? (mismatch ? 'Passwords don’t match' : undefined);

  // the email: under it, why it can't be used; inside it, a tick once the server says it is free
  const emailError = errors.email ?? (emailTaken ? (
    <span>
      An account with this email already exists.{' '}
      <Link href={AUTH_HREF.login} className="ra-link" onClick={go(AUTH_HREF.login)}>Sign in instead</Link>
    </span>
  ) : undefined);

  const describe = (key: Key, extra?: string) =>
    [errors[key] || (key === 'email' && emailTaken) ? `ra-${key}-error` : null, bothBad && formError ? 'ra-form-error' : null, extra]
      .filter(Boolean).join(' ') || undefined;

  return (
    <AuthShell id={mode} tape={c.tape}>
      <nav className="ra-tabs" data-mode={mode} aria-label="Sign in or create an account">
        <span className="ra-tabs__pill" aria-hidden="true" />
        <Link href={AUTH_HREF.login} aria-current={!isRegister ? 'page' : undefined} onClick={go(AUTH_HREF.login)}>Sign in</Link>
        <Link href={AUTH_HREF.register} aria-current={isRegister ? 'page' : undefined} onClick={go(AUTH_HREF.register)}>Create account</Link>
      </nav>

      <form className="ra-form" onSubmit={handleSubmit} noValidate aria-label={isRegister ? 'Create account' : 'Sign in'}>
        <AnimatePresence initial={false}>
          {formError && (
            <motion.div
              key="alert"
              className="ra-fold"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
            >
              <p id="ra-form-error" role="alert" className="ra-alert">{formError}</p>
            </motion.div>
          )}
        </AnimatePresence>

        <Fold show={isRegister}>
          <div className="ra-row">
            <Field id="ra-name" label="Full name" error={errors.name}>
              <TextInput
                ref={(el) => { refs.current.name = el; }}
                id="ra-name"
                name="name"
                autoComplete="name"
                placeholder="Jane Smith"
                icon="person"
                value={name}
                onChange={edit('name', setName)}
                invalid={!!errors.name}
                aria-describedby={describe('name')}
              />
            </Field>
          </div>
        </Fold>

        <div className="ra-row">
          <Field id="ra-email" label="Email" error={emailError}>
            <TextInput
              ref={(el) => { refs.current.email = el; }}
              id="ra-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@domain.com"
              icon="mail"
              value={email}
              onChange={edit('email', setEmail)}
              onBlur={emailCheck.flush}
              invalid={!!emailError || bothBad}
              ok={emailCheck.status === 'available' && !errors.email}
              busy={emailCheck.status === 'checking'}
              okLabel={isRegister ? 'Email is available' : undefined}
              aria-describedby={describe('email')}
            />
          </Field>
        </div>

        <div className="ra-row">
          <Field
            id="ra-password"
            label="Password"
            error={errors.password}
            extra={<StrengthWord password={isRegister ? password : ''} id="ra-password-strength" />}
          >
            <PasswordInput
              ref={(el) => { refs.current.password = el; }}
              id="ra-password"
              name="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
              value={password}
              onChange={edit('password', setPassword)}
              invalid={!!errors.password || bothBad}
              meter={isRegister}
              aria-describedby={describe('password', isRegister && password ? 'ra-password-strength' : undefined)}
            />
          </Field>
        </div>

        <Fold show={isRegister}>
          <div className="ra-row">
            <Field id="ra-confirm" label="Confirm password" error={confirmError}>
              <PasswordInput
                ref={(el) => { refs.current.confirm = el; }}
                id="ra-confirm"
                name="confirm-password"
                autoComplete="new-password"
                placeholder="Type it again"
                value={confirm}
                onChange={edit('confirm', setConfirm)}
                onFocus={() => setConfirmSeen(false)}
                onBlur={() => setConfirmSeen(true)}
                invalid={!!confirmError}
                ok={matches}
                aria-describedby={confirmError ? 'ra-confirm-error' : undefined}
              />
            </Field>
          </div>
        </Fold>

        <Fold show={!isRegister}>
          <div className="ra-row ra-between">
            <label className="ra-check">
              <input type="checkbox" name="remember" />
              Remember me
            </label>
            <Link href="/forgot-password" className="ra-link">Forgot password?</Link>
          </div>
        </Fold>

        <button className="btn btn--primary ra-submit" type="submit" disabled={loading}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={`${mode}-${loading}`}
              className="ra-submit__label"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.26, ease: EASE }}
            >
              {loading ? (
                <><span className="ra-spin" aria-hidden="true" />{c.busy}</>
              ) : (
                <>{c.submit}{Arrow}</>
              )}
            </motion.span>
          </AnimatePresence>
        </button>

        <div className="ra-or">or</div>

        <GoogleSignInButton
          disabled={loading}
          text={isRegister ? 'signup_with' : 'signin_with'}
          onSuccess={handleGoogle}
          onError={setFormError}
        />

      </form>
    </AuthShell>
  );
}
