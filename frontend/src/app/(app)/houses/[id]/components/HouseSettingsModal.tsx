'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Check, Copy, RefreshCw, Trash2 } from 'lucide-react';
import Modal from '@/components/Modal';
import SlideToConfirm from '@/components/ui/SlideToConfirm';
import SubmitButton from '@/components/ui/SubmitButton';
import { useActionStatus } from '@/hooks/useActionStatus';
import { housesApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import type { House } from '@/types';

interface Props {
  open: boolean;
  onClose: () => void;
  house: House;
  /** Called once the house is gone */
  onDeleted: () => void;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="text-sm font-semibold text-neutral-900">{children}</h3>;
}

/** Admin settings for a house: its name, its invite code, and deleting it. */
export default function HouseSettingsModal({ open, onClose, house, onDeleted }: Props) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(house.name);
  const [confirmNewCode, setConfirmNewCode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typedName, setTypedName] = useState('');
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renameAction = useActionStatus();
  const codeAction = useActionStatus();
  const deleteAction = useActionStatus();

  // Start fresh each time it opens.
  useEffect(() => {
    if (!open) return;
    setName(house.name);
    setConfirmNewCode(false);
    setConfirmDelete(false);
    setTypedName('');
  }, [open, house.name]);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const refreshHouse = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['houses'] }),
      queryClient.invalidateQueries({ queryKey: ['house', house.id] }),
    ]);

  const trimmed = name.trim();
  const canRename = trimmed.length >= 2 && trimmed !== house.name;

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRename) return;
    try {
      await renameAction.run(() => housesApi.update(house.id, { name: trimmed }));
      toast.success('House renamed');
      await refreshHouse();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not rename the house'));
    }
  };

  const copy = async () => {
    if (!house.inviteCode) return;
    try {
      await navigator.clipboard.writeText(house.inviteCode);
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked; the code is still selectable */
    }
  };

  const newCode = async () => {
    try {
      await codeAction.run(() => housesApi.regenerateInviteCode(house.id));
      toast.success('New invite code ready. The old one no longer works.');
      setConfirmNewCode(false);
      await refreshHouse();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not make a new code'));
    }
  };

  const nameMatches = typedName.trim().toLowerCase() === house.name.trim().toLowerCase();

  const remove = async () => {
    try {
      await deleteAction.run(() => housesApi.remove(house.id));
      toast.success(`Deleted ${house.name}`);
      // Drop the house's cached data so nothing tries to refetch it.
      queryClient.removeQueries({ queryKey: ['house', house.id] });
      void queryClient.invalidateQueries({ queryKey: ['houses'] });
      void queryClient.invalidateQueries({ queryKey: ['expenses'] });
      onDeleted();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete the house'));
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="House settings">
      <div className="flex flex-col gap-6">
        {/* Name */}
        <form onSubmit={rename} className="flex flex-col gap-2">
          <label className="label !mb-0" htmlFor="house-settings-name">
            House name
          </label>
          <div className="flex gap-2">
            <input
              id="house-settings-name"
              className="input !h-10 flex-1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={100}
              required
            />
            <SubmitButton
              status={renameAction.status}
              disabled={!canRename}
              className="!h-10 !px-4"
              labels={{ running: 'Saving…', done: 'Saved', failed: 'Retry' }}
            >
              Save
            </SubmitButton>
          </div>
        </form>

        {/* Invite code */}
        <section className="flex flex-col gap-2 border-t border-neutral-100 pt-6">
          <SectionTitle>Invite code</SectionTitle>
          <p className="text-sm text-neutral-500">Roommates join with this code from their Houses page.</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copy}
              aria-label={copied ? 'Invite code copied' : `Copy invite code ${house.inviteCode}`}
              className="group inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white/70 px-3 font-mono text-sm font-medium tracking-wider text-neutral-900 transition-colors hover:border-neutral-900"
            >
              {house.inviteCode}
              {copied ? (
                <Check className="size-3.5 text-emerald-600" strokeWidth={2.5} aria-hidden />
              ) : (
                <Copy className="size-3.5 text-neutral-500 group-hover:text-neutral-900" aria-hidden />
              )}
            </button>
            {!confirmNewCode && (
              <button
                type="button"
                onClick={() => setConfirmNewCode(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              >
                <RefreshCw className="size-3.5" aria-hidden />
                New code
              </button>
            )}
          </div>
          {confirmNewCode && (
            <div className="mt-2 flex flex-col gap-3 rounded-xl bg-neutral-50 p-4">
              <p className="text-sm text-neutral-700">
                The current code stops working straight away. Use this if it was shared with someone who shouldn&apos;t
                join. People already in the house stay in.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary !py-2"
                  onClick={() => setConfirmNewCode(false)}
                  disabled={codeAction.status === 'running'}
                >
                  Cancel
                </button>
                <SubmitButton
                  type="button"
                  status={codeAction.status}
                  onClick={newCode}
                  className="!py-2"
                  labels={{ running: 'Making…', done: 'Done', failed: 'Try again' }}
                >
                  Make a new code
                </SubmitButton>
              </div>
            </div>
          )}
        </section>

        {/* Delete */}
        <section className="flex flex-col gap-2 border-t border-neutral-100 pt-6">
          <SectionTitle>Delete house</SectionTitle>
          <p className="text-sm text-neutral-500">
            Removes the house for everyone: chores, turns, expenses, chat, swaps and penalties. This can&apos;t be undone.
          </p>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-lg border border-red-200 bg-white/70 px-3 py-2 text-sm font-semibold text-red-600 transition-colors hover:border-red-600 hover:bg-red-50"
            >
              <Trash2 className="size-4" aria-hidden />
              Delete house
            </button>
          ) : (
            <div className="mt-2 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
              <label className="text-sm font-semibold text-neutral-900" htmlFor="house-settings-confirm">
                Type <span className="font-bold">{house.name}</span> to confirm
              </label>
              <input
                id="house-settings-confirm"
                className="input !h-10 !bg-white"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
              <SlideToConfirm
                label={nameMatches ? 'Slide to delete the house' : 'Type the house name first'}
                status={deleteAction.status}
                disabled={!nameMatches}
                onConfirm={remove}
                labels={{ running: 'Deleting…', done: 'Deleted', failed: 'Could not delete' }}
              />
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  setTypedName('');
                }}
                disabled={deleteAction.status === 'running'}
                className="self-start text-sm font-semibold text-neutral-500 hover:text-neutral-900"
              >
                Cancel
              </button>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
