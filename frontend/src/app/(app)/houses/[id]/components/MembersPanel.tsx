'use client';

import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import toast from 'react-hot-toast';
import { Check, ChevronDown, Copy, LogOut } from 'lucide-react';
import Modal from '@/components/Modal';
import SlideToConfirm from '@/components/ui/SlideToConfirm';
import SubmitButton from '@/components/ui/SubmitButton';
import { housesApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import { useActionStatus } from '@/hooks/useActionStatus';
import type { House, HouseMember } from '@/types';

interface Props {
  open: boolean;
  onClose: () => void;
  house: House;
  members: HouseMember[];
  viewerId?: string;
  isAdmin: boolean;
  /** Refetch the house after any change */
  onChanged: () => void;
  /** Called once the viewer has left */
  onLeft: () => void;
}

/**
 * Everything about the people in a house, in one place: invite, the member list
 * with per-person actions (admin, away, remove), and leaving the house yourself.
 */
export default function MembersPanel({ open, onClose, house, members, viewerId, isAdmin, onChanged, onLeft }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const leaveAction = useActionStatus();

  const current = members
    .filter((m) => m.status !== 'inactive')
    .sort((a, b) =>
      a.userId === viewerId ? -1 : b.userId === viewerId ? 1 : (a.user?.name ?? '').localeCompare(b.user?.name ?? ''),
    );
  const me = current.find((m) => m.userId === viewerId);
  const otherActiveAdmins = current.filter(
    (m) => m.userId !== viewerId && m.role === 'admin' && m.status === 'active',
  ).length;
  // The backend keeps at least one admin, so the last admin hands the role on before leaving.
  const leaveBlocked = me?.role === 'admin' && otherActiveAdmins === 0;

  const close = () => {
    setExpanded(null);
    setConfirmLeave(false);
    onClose();
  };

  const leave = async () => {
    try {
      await leaveAction.run(() => housesApi.leave(house.id));
      toast.success(`You left ${house.name}`);
      onLeft();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not leave the house'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Members"
      footer={
        confirmLeave ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-neutral-600">
              You&apos;ll lose access to {house.name}&apos;s chores, expenses and chat. Your turns that aren&apos;t
              handed in are expired.
            </p>
            <SlideToConfirm
              label="Slide to leave"
              status={leaveAction.status}
              onConfirm={leave}
              labels={{ running: 'Leaving…', done: 'Left', failed: 'Could not leave' }}
            />
            <button
              type="button"
              onClick={() => setConfirmLeave(false)}
              className="text-sm font-semibold text-neutral-500 hover:text-neutral-900"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-neutral-500">
              {leaveBlocked
                ? current.length > 1
                  ? 'Make someone else an admin before you leave.'
                  : 'You’re the only member. Invite someone and make them admin to leave.'
                : 'Moving out?'}
            </p>
            <button
              type="button"
              disabled={leaveBlocked}
              onClick={() => setConfirmLeave(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
            >
              <LogOut className="size-4" />
              Leave house
            </button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-6">
        {isAdmin && <InviteSection house={house} onAdded={onChanged} />}

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">
            {current.length} {current.length === 1 ? 'member' : 'members'}
          </h3>
          <ul className="-mx-2">
            {current.map((m) => (
              <MemberRow
                key={m.userId}
                houseId={house.id}
                member={m}
                isMe={m.userId === viewerId}
                viewerIsAdmin={isAdmin}
                isLastAdmin={m.role === 'admin' && current.filter((x) => x.role === 'admin' && x.status === 'active').length <= 1}
                open={expanded === m.userId}
                onToggle={() => setExpanded((cur) => (cur === m.userId ? null : m.userId))}
                onChanged={() => {
                  setExpanded(null);
                  onChanged();
                }}
              />
            ))}
          </ul>
        </section>
      </div>
    </Modal>
  );
}

function InviteSection({ house, onAdded }: { house: House; onAdded: () => void }) {
  const [email, setEmail] = useState('');
  const [copied, setCopied] = useState(false);
  const addAction = useActionStatus();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    if (!house.inviteCode) return;
    try {
      await navigator.clipboard.writeText(house.inviteCode);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked; the code is still selectable */
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addAction.run(() => housesApi.addMemberByEmail(house.id, email.trim()));
      toast.success('Roommate added');
      setEmail('');
      onAdded();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not add them. They need a Roomies account first.'));
    }
  };

  return (
    <section className="rounded-xl bg-neutral-50 p-4">
      <h3 className="text-sm font-semibold text-neutral-900">Invite a roommate</h3>
      {house.inviteCode && (
        <div className="mt-3 flex items-center gap-3">
          <span className="text-sm text-neutral-500">Share the code</span>
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? 'Invite code copied' : `Copy invite code ${house.inviteCode}`}
            className="group inline-flex h-8 items-center gap-2 rounded-lg border border-neutral-200 bg-white/70 px-3 font-mono text-sm font-medium tracking-wider text-neutral-900 transition-colors hover:border-neutral-900"
          >
            {house.inviteCode}
            {copied ? (
              <Check className="size-3.5 text-emerald-600" strokeWidth={2.5} />
            ) : (
              <Copy className="size-3.5 text-neutral-400 group-hover:text-neutral-900" />
            )}
          </button>
        </div>
      )}
      <form onSubmit={add} className="mt-3 flex gap-2">
        <label htmlFor="invite-email" className="sr-only">
          Their email
        </label>
        <input
          id="invite-email"
          type="email"
          className="input !h-10 flex-1 !bg-white"
          placeholder="or add by email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <SubmitButton
          status={addAction.status}
          disabled={!email.includes('@')}
          className="!h-10 !px-4"
          labels={{ running: 'Adding…', done: 'Added', failed: 'Retry' }}
        >
          Add
        </SubmitButton>
      </form>
    </section>
  );
}

interface RowProps {
  houseId: string;
  member: HouseMember;
  isMe: boolean;
  viewerIsAdmin: boolean;
  isLastAdmin: boolean;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}

function MemberRow({ houseId, member, isMe, viewerIsAdmin, isLastAdmin, open, onToggle, onChanged }: RowProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const removeAction = useActionStatus();
  const [busy, setBusy] = useState(false);

  const name = member.user?.name ?? 'Roommate';
  const away = member.status === 'on_leave';
  const isAdminRole = member.role === 'admin';
  const canManage = viewerIsAdmin && !isMe;
  const hasActions = isMe || canManage;

  const tags = [isAdminRole && 'Admin', away && 'Away'].filter(Boolean).join(' · ');

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      onChanged();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'That didn’t work. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (status: 'active' | 'on_leave') =>
    act(
      () => housesApi.updateMember(houseId, member.userId, status),
      status === 'on_leave'
        ? isMe
          ? 'You’re away. You’ll be skipped in the rotation.'
          : `${name} is marked away`
        : isMe
          ? 'Welcome back'
          : `${name} is back`,
    );

  const setRole = (role: 'admin' | 'member') =>
    act(
      () => housesApi.updateRole(houseId, member.userId, role),
      role === 'admin' ? `${name} is now an admin` : `${name} is no longer an admin`,
    );

  const remove = async () => {
    try {
      await removeAction.run(() => housesApi.updateMember(houseId, member.userId, 'inactive'));
      toast.success(`${name} was removed`);
      onChanged();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not remove them'));
    }
  };

  const actionBtn =
    'rounded-lg border border-neutral-200 bg-white/70 px-3 py-1.5 text-sm font-semibold text-neutral-900 transition-colors hover:border-neutral-900 disabled:opacity-50';

  return (
    <li className={clsx('rounded-xl transition-colors', open && 'bg-neutral-50')}>
      <button
        type="button"
        onClick={hasActions ? onToggle : undefined}
        disabled={!hasActions}
        aria-expanded={hasActions ? open : undefined}
        className={clsx(
          'flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left',
          hasActions ? 'hover:bg-neutral-50' : 'cursor-default',
        )}
      >
        <span
          aria-hidden
          className={clsx(
            'relative flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold',
            isMe ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700',
            away && 'opacity-60',
          )}
        >
          {name[0]?.toUpperCase() ?? '?'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-neutral-900">
            {name}
            {isMe && <span className="ml-1.5 font-medium text-neutral-400">you</span>}
          </span>
          <span className="block truncate text-sm text-neutral-500">{member.user?.email}</span>
        </span>
        {tags && <span className="shrink-0 text-xs font-medium text-neutral-500">{tags}</span>}
        {hasActions && (
          <ChevronDown
            aria-hidden
            className={clsx('size-4 shrink-0 text-neutral-400 transition-transform', open && 'rotate-180')}
          />
        )}
      </button>

      {open && (
        <div className="px-2 pb-3 pl-14">
          {confirmRemove ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-neutral-600">
                {name} loses access to the house. Turns they haven&apos;t handed in are expired; their history stays.
              </p>
              <SlideToConfirm
                label={`Slide to remove ${name}`}
                status={removeAction.status}
                onConfirm={remove}
                labels={{ running: 'Removing…', done: 'Removed', failed: 'Could not remove' }}
              />
              <button
                type="button"
                onClick={() => setConfirmRemove(false)}
                className="self-start text-sm font-semibold text-neutral-500 hover:text-neutral-900"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <p className="mb-2.5 text-sm text-neutral-500">
                {away
                  ? `${isMe ? 'You’re' : `${name} is`} away and skipped in the chore rotation.`
                  : isMe
                    ? 'Going away? You’ll be skipped in the chore rotation until you’re back.'
                    : `Joined ${new Date(member.joinedAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setStatus(away ? 'active' : 'on_leave')}
                  className={actionBtn}
                >
                  {away ? (isMe ? 'I’m back' : 'Mark as back') : isMe ? 'Mark me away' : 'Mark as away'}
                </button>
                {canManage && (
                  <button
                    type="button"
                    disabled={busy || (isAdminRole && isLastAdmin)}
                    onClick={() => setRole(isAdminRole ? 'member' : 'admin')}
                    className={actionBtn}
                  >
                    {isAdminRole ? 'Remove admin' : 'Make admin'}
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmRemove(true)}
                    className="rounded-lg px-3 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                  >
                    Remove from house
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}
