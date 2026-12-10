'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { usersApi } from '@/lib/endpoints';
import { Trash2 } from 'lucide-react';
import DodgeField from '@/components/ui/reactbits/DodgeField';

const TAUNTS = ['Delete my account', 'Nope', 'Too slow', 'Reconsidering?', 'Fine. Take it.'];

function label(dodges: number, gave: boolean, busy: boolean) {
  if (busy) return 'Deleting…';
  if (gave) return TAUNTS[4];
  return TAUNTS[Math.min(dodges, 3)];
}

export function DeleteAccountSection() {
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
      const msg = (e as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setError(msg ?? 'Could not delete your account.');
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
          <Trash2 className="size-4" />
          Delete account
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4"
          onClick={close}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-sheet w-full max-w-lg rounded-3xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[#171717]">Leaving so soon?</h3>
            <p className="text-sm text-[#737373] mt-1">
              Enter your password if you have one, then catch the button below. It&apos;s shy, but it
              gives in eventually.
            </p>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (if set)"
              className="input mt-4 w-full"
              autoComplete="current-password"
            />
            {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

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
                  onClick={() => {
                    if (gave || window.matchMedia('(hover: none)').matches) doDelete();
                  }}
                  className="btn-danger"
                >
                  {label(dodges, gave, busy)}
                </button>
              )}
            </DodgeField>

            <div className="flex justify-end">
              <button onClick={close} className="btn-secondary" disabled={busy}>
                Keep my account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
