'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { usersApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import { Trash2 } from 'lucide-react';
import Modal from '@/components/Modal';
import DodgeField from '@/components/ui/reactbits/DodgeField';

const TAUNTS = ['Delete my account', 'Nope', 'Too slow', 'Reconsidering?', 'Fine. Take it.'];

function label(dodges: number, gave: boolean, busy: boolean) {
  if (busy) return 'Deleting…';
  if (gave) return TAUNTS[4];
  return TAUNTS[Math.min(dodges, 3)];
}

interface Props {
  /** False for accounts that only sign in with Google (no password to confirm). Unknown → ask. */
  hasPassword?: boolean;
}

export function DeleteAccountSection({ hasPassword = true }: Props) {
  const { logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPassword('');
    setError('');
  };

  const doDelete = async () => {
    setBusy(true);
    setError('');
    try {
      await usersApi.deleteAccount(password || undefined);
      await logout();
      router.push('/login');
    } catch (e: unknown) {
      setError(getApiErrorMessage(e, 'Could not delete your account.'));
      setBusy(false);
    }
  };

  return (
    <div className="px-5 py-5 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div>
          <p className="font-semibold text-neutral-900">Delete account</p>
          <p className="mt-0.5 text-sm text-neutral-500">
            Permanently removes your account and access to your houses. This can&apos;t be undone.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg border border-red-200 bg-white/70 px-4 py-2 text-sm font-semibold text-red-600 transition-colors hover:border-red-600 hover:bg-red-50 sm:self-auto"
        >
          <Trash2 className="size-4" aria-hidden />
          Delete account
        </button>
      </div>

      <Modal
        open={open}
        onClose={close}
        title="Leaving so soon?"
        size="lg"
        footer={
          <div className="flex justify-end">
            <button type="button" onClick={close} className="btn-secondary" disabled={busy}>
              Keep my account
            </button>
          </div>
        }
      >
        <p className="text-sm text-neutral-500">
          {hasPassword ? 'Enter your password, then catch' : 'Catch'} the button below. It&apos;s shy, but it gives in
          eventually.
        </p>

        {hasPassword && (
          <div className="mt-4">
            <label className="label" htmlFor="delete-password">Your password</label>
            <input
              id="delete-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input w-full"
              autoComplete="current-password"
              aria-describedby={error ? 'delete-error' : undefined}
              aria-invalid={!!error || undefined}
              autoFocus
            />
          </div>
        )}
        {error && (
          <p id="delete-error" role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <DodgeField
          inkColor="#171717"
          contrastColor="#ffffff"
          fieldHeight={220}
          patience={3}
          reach={80}
          notice="On touch screens it won't run away — tap to delete."
          disabled={busy}
          className="mt-2"
        >
          {({ dodges, gave }) => (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                // The dodge is a pointer joke: keyboard presses (detail 0) and touch go straight through.
                if (gave || e.detail === 0 || window.matchMedia('(hover: none)').matches) doDelete();
              }}
              className="btn-danger"
            >
              {label(dodges, gave, busy)}
            </button>
          )}
        </DodgeField>
      </Modal>
    </div>
  );
}
