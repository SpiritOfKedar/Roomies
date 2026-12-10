'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usersApi } from '@/lib/endpoints';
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
          <p className="mt-0.5 text-sm text-neutral-500">{description}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const initial = user?.name?.[0]?.toUpperCase() ?? '?';

  const [recovery, setRecovery] = useState<RecoveryStatus | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState(true);
  const [editingRecovery, setEditingRecovery] = useState(false);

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

  return (
    <div className="max-w-2xl space-y-8">
      <header className="flex items-center gap-4">
        <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-2xl font-bold text-white">
          {initial}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-neutral-900 md:text-3xl">{user?.name}</h1>
          <p className="mt-0.5 truncate text-sm text-neutral-500">
            {user?.email}
            {user?.createdAt && <> · joined {format(new Date(user.createdAt), 'MMMM yyyy')}</>}
          </p>
        </div>
      </header>

      <section>
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">Account</h2>
        <div className="divide-y divide-neutral-100 glass rounded-2xl">
          <Row
            title="Account recovery"
            description={
              recoveryLoading ? (
                'Checking…'
              ) : !recovery ? (
                'Couldn’t load your recovery settings.'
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
              recovery &&
              !editingRecovery && (
                <button type="button" className="btn-secondary !py-2" onClick={() => setEditingRecovery(true)}>
                  {recoveryOn ? 'Change' : 'Set up'}
                </button>
              )
            }
          >
            {recovery && editingRecovery && (
              <div className="mt-5 border-t border-neutral-100 pt-5">
                <SecurityQuestionsForm
                  status={recovery}
                  onSaved={() => {
                    setEditingRecovery(false);
                    loadRecovery();
                  }}
                  onCancel={() => setEditingRecovery(false)}
                />
              </div>
            )}
          </Row>

          <Row
            title="Sign out"
            description="Sign out of Roomies on this device."
            action={
              <button type="button" onClick={handleLogout} className="btn-secondary !py-2">
                <LogOut className="size-4" />
                Sign out
              </button>
            }
          />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">Danger zone</h2>
        <div className="glass rounded-2xl">
          <DeleteAccountSection />
        </div>
      </section>
    </div>
  );
}
