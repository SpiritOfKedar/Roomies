'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useActionStatus } from '@/hooks/useActionStatus';
import { usersApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import SubmitButton from '@/components/ui/SubmitButton';
import { SecurityQuestionsForm } from '@/components/SecurityQuestionsForm';
import { DeleteAccountSection } from '@/components/DeleteAccountSection';
import type { RecoveryStatus } from '@/types';

function Row({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="px-5 py-5 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="font-semibold text-neutral-900">{title}</p>
          <div className="mt-0.5 text-sm text-neutral-500">{description}</div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}

/** Inline form under a row, separated by a rule. */
function RowForm({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 border-t border-neutral-100 pt-5">{children}</div>;
}

function NameForm({ initial, onDone }: { initial: string; onDone: () => void }) {
  const { updateUser } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState(initial);
  const { status, run } = useActionStatus();
  const trimmed = name.trim();
  const canSave = trimmed.length >= 2 && trimmed !== initial;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    try {
      const { data } = await run(() => usersApi.updateProfile({ name: trimmed }));
      updateUser({ name: data.data.name });
      // Your name appears in every house's member list.
      void queryClient.invalidateQueries({ queryKey: ['houses'] });
      void queryClient.invalidateQueries({ queryKey: ['house'] });
      toast.success('Name updated');
      onDone();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update your name'));
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div>
        <label className="label" htmlFor="profile-name">Name</label>
        <input
          id="profile-name"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          minLength={2}
          maxLength={100}
          required
          autoFocus
        />
        <p className="mt-1.5 text-xs text-neutral-500">Your housemates see this on chores, expenses and chat.</p>
      </div>
      <div className="flex gap-3">
        <button type="button" className="btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <SubmitButton status={status} disabled={!canSave} labels={{ running: 'Saving…', done: 'Saved', failed: 'Try again' }}>
          Save name
        </SubmitButton>
      </div>
    </form>
  );
}

function PasswordForm({ hasPassword, onDone }: { hasPassword: boolean; onDone: () => void }) {
  const { replaceTokens } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const { status, run } = useActionStatus();

  const tooShort = next.length > 0 && next.length < 8;
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSave = (!hasPassword || current.length > 0) && next.length >= 8 && confirm === next;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    try {
      const { data } = await run(() =>
        usersApi.changePassword({ ...(hasPassword ? { currentPassword: current } : {}), newPassword: next }),
      );
      // Every other session was signed out; this device gets a fresh one.
      replaceTokens(data.data.accessToken, data.data.refreshToken);
      toast.success(
        hasPassword
          ? 'Password changed. You’ve been signed out everywhere else.'
          : 'Password added. You can now sign in with your email too.',
      );
      onDone();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not change your password'));
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {hasPassword && (
        <div>
          <label className="label" htmlFor="password-current">Current password</label>
          <input
            id="password-current"
            type="password"
            className="input"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            required
            autoFocus
          />
        </div>
      )}
      <div>
        <label className="label" htmlFor="password-new">New password</label>
        <input
          id="password-new"
          type="password"
          className="input"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
          autoFocus={!hasPassword}
          aria-invalid={tooShort || undefined}
          aria-describedby="password-new-hint"
        />
        <p id="password-new-hint" className={`mt-1.5 text-xs ${tooShort ? 'text-red-600' : 'text-neutral-500'}`}>
          At least 8 characters.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="password-confirm">Type it again</label>
        <input
          id="password-confirm"
          type="password"
          className="input"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          required
          aria-invalid={mismatch || undefined}
          aria-describedby={mismatch ? 'password-confirm-error' : undefined}
        />
        {mismatch && (
          <p id="password-confirm-error" className="mt-1.5 text-xs text-red-600">
            The two passwords don&apos;t match.
          </p>
        )}
      </div>
      <div className="flex gap-3">
        <button type="button" className="btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <SubmitButton status={status} disabled={!canSave} labels={{ running: 'Saving…', done: 'Saved', failed: 'Try again' }}>
          {hasPassword ? 'Change password' : 'Add password'}
        </SubmitButton>
      </div>
    </form>
  );
}

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const initial = user?.name?.[0]?.toUpperCase() ?? '?';

  const [recovery, setRecovery] = useState<RecoveryStatus | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState(true);
  const [editing, setEditing] = useState<'name' | 'password' | 'recovery' | null>(null);

  const loadRecovery = useCallback(async () => {
    setRecoveryLoading(true);
    try {
      const { data } = await usersApi.getRecoveryStatus();
      setRecovery(data.data);
    } catch {
      setRecovery(null);
    } finally {
      setRecoveryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecovery();
  }, [loadRecovery]);

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  const recoveryOn = !!recovery?.hasSecurityQuestions;
  // Unknown until the recovery status loads; assume a password so the form asks for it.
  const hasPassword = recovery?.hasPassword ?? true;
  const close = () => setEditing(null);

  return (
    <div className="max-w-2xl space-y-8">
      <header className="flex items-center gap-4">
        {user?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google profile photo
          <img src={user.avatarUrl} alt="" className="size-16 shrink-0 rounded-full object-cover ring-1 ring-black/5" />
        ) : (
          <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-2xl font-bold text-white">
            {initial}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-neutral-900 md:text-3xl">{user?.name}</h1>
          <p className="mt-0.5 truncate text-sm text-neutral-500">
            {user?.email}
            {user?.createdAt && <> · joined {format(new Date(user.createdAt), 'MMMM yyyy')}</>}
          </p>
        </div>
      </header>

      <section>
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">Profile</h2>
        <div className="divide-y divide-neutral-100 glass rounded-2xl">
          <Row
            title="Name"
            description={user?.name}
            action={
              editing !== 'name' && (
                <button type="button" className="btn-secondary !py-2" onClick={() => setEditing('name')}>
                  Edit
                </button>
              )
            }
          >
            {editing === 'name' && user && (
              <RowForm>
                <NameForm initial={user.name} onDone={close} />
              </RowForm>
            )}
          </Row>

          <Row
            title="Email"
            description={
              <>
                {user?.email}
                <span className="mt-0.5 block text-xs">You sign in with this. It can&apos;t be changed here yet.</span>
              </>
            }
          />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">Sign-in &amp; security</h2>
        <div className="divide-y divide-neutral-100 glass rounded-2xl">
          <Row
            title="Password"
            description={
              recoveryLoading && !recovery
                ? 'Checking…'
                : hasPassword
                  ? 'Changing it signs you out on your other devices.'
                  : 'You sign in with Google. Add a password to also sign in with your email.'
            }
            action={
              editing !== 'password' && !(recoveryLoading && !recovery) && (
                <button type="button" className="btn-secondary !py-2" onClick={() => setEditing('password')}>
                  {hasPassword ? 'Change' : 'Add a password'}
                </button>
              )
            }
          >
            {editing === 'password' && (
              <RowForm>
                <PasswordForm
                  hasPassword={hasPassword}
                  onDone={() => {
                    close();
                    void loadRecovery();
                  }}
                />
              </RowForm>
            )}
          </Row>

          <Row
            title="Account recovery"
            description={
              recoveryLoading ? (
                'Checking…'
              ) : !recovery ? (
                <span role="alert">Couldn’t load your recovery settings.</span>
              ) : recoveryOn ? (
                <>
                  <span className="font-medium text-emerald-600">On</span> · {recovery.questionCount} security
                  questions can unlock your account if you forget your password.
                </>
              ) : (
                <>
                  <span className="font-medium text-amber-600">Not set up</span> · Add security questions so you
                  can get back in if you forget your password.
                </>
              )
            }
            action={
              !recoveryLoading && !recovery ? (
                <button type="button" className="btn-secondary !py-2" onClick={() => void loadRecovery()}>
                  Try again
                </button>
              ) : (
                recovery &&
                editing !== 'recovery' && (
                  <button type="button" className="btn-secondary !py-2" onClick={() => setEditing('recovery')}>
                    {recoveryOn ? 'Change' : 'Set up'}
                  </button>
                )
              )
            }
          >
            {recovery && editing === 'recovery' && (
              <RowForm>
                <SecurityQuestionsForm
                  status={recovery}
                  onSaved={() => {
                    close();
                    loadRecovery();
                  }}
                  onCancel={close}
                />
              </RowForm>
            )}
          </Row>

          <Row
            title="Sign out"
            description="Sign out of Roomies on this device."
            action={
              <button type="button" onClick={handleLogout} className="btn-secondary !py-2">
                <LogOut className="size-4" aria-hidden />
                Sign out
              </button>
            }
          />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">Danger zone</h2>
        <div className="glass rounded-2xl">
          <DeleteAccountSection hasPassword={recovery?.hasPassword ?? true} />
        </div>
      </section>
    </div>
  );
}
