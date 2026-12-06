'use client';

import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { recoveryApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import type { RecoveryTokenType } from '@/types';
import AuthShell from '@/components/auth/AuthShell';
import { Field, PasswordInput, StrengthWord, SubmitButton } from '@/components/auth/fields';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const type = (searchParams.get('type') ?? 'email') as RecoveryTokenType;

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [verifying, setVerifying] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!token || (type !== 'email' && type !== 'recovery')) {
      setVerifying(false);
      setTokenValid(false);
      return;
    }

    recoveryApi
      .verifyToken(token, type)
      .then(() => {
        setTokenValid(true);
      })
      .catch(() => {
        setTokenValid(false);
      })
      .finally(() => setVerifying(false));
  }, [token, type]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await recoveryApi.resetPassword(token, type, password);
      setSuccess(true);
      setTimeout(() => router.push('/login'), 2500);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Failed to reset password.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell id="reset" tape="New password">
      <div className="ra-card__head">
        <p className="ra-card__sub">Choose a new password for your account.</p>
      </div>

      {verifying && <p className="ra-card__sub">Checking your reset link…</p>}

      {!verifying && !tokenValid && (
        <div className="ra-stack">
          <p role="alert" className="ra-alert" style={{ margin: 0 }}>This reset link is invalid or has expired.</p>
          <Link href="/forgot-password" className="ra-link" style={{ justifySelf: 'start' }}>Request a new reset link</Link>
        </div>
      )}

      {!verifying && tokenValid && !success && (
        <form onSubmit={handleSubmit} className="ra-form">
          {error && <p role="alert" className="ra-alert">{error}</p>}
          <div className="ra-row">
            <Field id="ra-password" label="New password" extra={<StrengthWord password={password} id="ra-password-strength" />}>
              <PasswordInput
                id="ra-password"
                name="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
                meter
                aria-describedby={password ? 'ra-password-strength' : undefined}
              />
            </Field>
          </div>
          <div className="ra-row">
            <Field id="ra-confirm" label="Confirm password">
              <PasswordInput
                id="ra-confirm"
                name="confirm-password"
                autoComplete="new-password"
                placeholder="Type it again"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                minLength={8}
                required
                ok={!!confirm && confirm === password}
              />
            </Field>
          </div>
          <SubmitButton loading={loading} busy="Updating…">Update password</SubmitButton>
        </form>
      )}

      {success && (
        <p role="status" className="ra-alert ra-alert--ok">Password updated. Taking you to sign in…</p>
      )}

      <p className="ra-foot">
        <Link href="/login" className="ra-link">Back to sign in</Link>
      </p>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="ra-stage"><p className="ra-lead">Loading…</p></div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
