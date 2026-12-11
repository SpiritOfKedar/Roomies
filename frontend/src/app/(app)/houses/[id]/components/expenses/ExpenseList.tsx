'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ExternalLink, ReceiptText } from 'lucide-react';
import Modal from '@/components/Modal';
import { formatINR } from '@/lib/currency';
import type { Expense } from '@/types';

interface Props {
  expenses: Expense[];
  currentUserId?: string;
  /** House name per row, for lists that span several houses */
  houseNameOf?: (houseId: string) => string | undefined;
  /** Payer confirms a share was paid back; resolves when the request is done */
  onSettle: (expense: Expense, splitId: string) => Promise<void>;
}

/** What this expense means for the viewer, in one short phrase. */
function yourStake(exp: Expense, userId?: string): { text: string; tone: string } {
  const splits = exp.splits ?? [];
  if (exp.paidBy === userId) {
    const owed = splits
      .filter((s) => s.owedBy !== userId && s.status !== 'settled')
      .reduce((sum, s) => sum + Number(s.amount), 0);
    return owed > 0
      ? { text: `you're owed ${formatINR(owed)}`, tone: 'text-emerald-600' }
      : { text: 'everyone paid you back', tone: 'text-neutral-500' };
  }
  const mine = splits.filter((s) => s.owedBy === userId);
  if (mine.length === 0) return { text: 'not part of this', tone: 'text-neutral-500' };
  const due = mine.filter((s) => s.status !== 'settled').reduce((sum, s) => sum + Number(s.amount), 0);
  return due > 0
    ? { text: `you owe ${formatINR(due)}`, tone: 'text-red-600' }
    : { text: 'you paid your share', tone: 'text-neutral-500' };
}

/** Expenses newest first, grouped by month; a row opens to show who has paid back. */
export default function ExpenseList({ expenses, currentUserId, houseNameOf, onSettle }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [settling, setSettling] = useState<Set<string>>(new Set());
  const [receipt, setReceipt] = useState<{ url: string; title: string } | null>(null);

  // Names come with each expense, so this works across houses and for people who have left.
  const nameOf = (userId: string, name?: string) =>
    userId === currentUserId ? 'You' : name ?? 'Former member';

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const settle = async (exp: Expense, splitId: string) => {
    setSettling((prev) => new Set(prev).add(splitId));
    try {
      await onSettle(exp, splitId);
    } finally {
      setSettling((prev) => {
        const next = new Set(prev);
        next.delete(splitId);
        return next;
      });
    }
  };

  const groups: { month: string; items: Expense[] }[] = [];
  for (const exp of expenses) {
    const month = format(new Date(exp.createdAt), 'MMMM yyyy');
    const last = groups[groups.length - 1];
    if (last?.month === month) last.items.push(exp);
    else groups.push({ month, items: [exp] });
  }

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <section key={group.month} className="flex flex-col gap-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            {group.month}
            <span className="ml-1.5 text-neutral-500">{group.items.length}</span>
          </h3>

          <ul className="glass-inset divide-y divide-neutral-100 overflow-hidden rounded-2xl">
            {group.items.map((exp) => {
              const date = new Date(exp.createdAt);
              const splits = exp.splits ?? [];
              const paidBack = splits.filter((s) => s.owedBy !== exp.paidBy && s.status === 'settled').length;
              const othersCount = splits.filter((s) => s.owedBy !== exp.paidBy).length;
              const stake = yourStake(exp, currentUserId);
              const isOpen = expanded.has(exp.id);
              const houseName = houseNameOf?.(exp.houseId);
              const panelId = `expense-${exp.id}`;

              return (
                <li key={exp.id}>
                  <button
                    type="button"
                    onClick={() => toggle(exp.id)}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/20 sm:gap-4"
                  >
                    <div className="flex w-10 shrink-0 flex-col items-center leading-none">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                        {format(date, 'MMM')}
                      </span>
                      <span className="mt-1 text-lg font-bold tabular-nums text-neutral-900">{format(date, 'd')}</span>
                    </div>

                    {/* Two lines: title and amount, then where/who paid and your share.
                        Phones keep the house name but drop "who paid", so your share fits. */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="truncate font-semibold text-neutral-900">{exp.description}</p>
                        <p className="shrink-0 font-bold tabular-nums text-neutral-900">{formatINR(exp.amount)}</p>
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-3 text-sm">
                        <p className="min-w-0 truncate text-neutral-500">
                          {houseName && <span className="font-medium text-neutral-700">{houseName}</span>}
                          <span className="hidden sm:inline">
                            {houseName && ' · '}
                            {nameOf(exp.paidBy, exp.payer?.name)} paid
                            {splits.length > 0 && ` · split ${splits.length} ways`}
                          </span>
                        </p>
                        <p className={`shrink-0 font-medium ${stake.tone}`}>{stake.text}</p>
                      </div>
                    </div>

                    <ChevronDown
                      aria-hidden
                      className={`size-4 shrink-0 text-neutral-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <div id={panelId} className="border-t border-neutral-100 bg-neutral-50/60 px-4 py-4 sm:pl-[4.5rem]">
                      <div className="mb-3 flex items-center justify-between gap-3 text-sm">
                        <span className="text-neutral-500">
                          {othersCount > 0 ? `${paidBack} of ${othersCount} paid back` : 'Nobody else to pay back'}
                        </span>
                        {exp.receiptUrl && (
                          <button
                            type="button"
                            onClick={() => setReceipt({ url: exp.receiptUrl!, title: exp.description })}
                            className="inline-flex items-center gap-1 font-semibold text-neutral-900 hover:underline"
                          >
                            <ReceiptText className="size-3.5" aria-hidden /> Receipt
                          </button>
                        )}
                      </div>

                      <ul className="space-y-2">
                        {splits.map((split) => {
                          const isPayer = split.owedBy === exp.paidBy;
                          const settled = isPayer || split.status === 'settled';
                          const canMark = exp.paidBy === currentUserId && !isPayer && !settled;
                          const busy = settling.has(split.id);
                          return (
                            <li key={split.id} className="flex items-center gap-3 text-sm">
                              <span
                                aria-hidden
                                className={`size-1.5 shrink-0 rounded-full ${settled ? 'bg-emerald-500' : 'bg-amber-500'}`}
                              />
                              <span className="min-w-0 flex-1 truncate text-neutral-800">
                                {nameOf(split.owedBy, split.user?.name)}
                                <span className="text-neutral-500">
                                  {' · '}
                                  {isPayer ? 'paid the bill' : settled ? 'paid back' : 'hasn’t paid'}
                                </span>
                              </span>
                              {canMark && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-busy={busy || undefined}
                                  onClick={() => settle(exp, split.id)}
                                  className="shrink-0 rounded-md border border-neutral-200 bg-white/70 px-2.5 py-1 text-xs font-semibold text-neutral-900 transition-colors hover:border-neutral-900 disabled:cursor-wait disabled:opacity-60 disabled:hover:border-neutral-200"
                                >
                                  {busy ? 'Saving…' : 'Mark received'}
                                </button>
                              )}
                              {/* Amount last, so every row's amount lines up on the right. */}
                              <span className="shrink-0 font-semibold tabular-nums text-neutral-900">
                                {formatINR(split.amount)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <Modal
        open={receipt !== null}
        onClose={() => setReceipt(null)}
        title={receipt ? `Receipt · ${receipt.title}` : ''}
        size="lg"
      >
        {receipt && (
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- remote upload URL */}
            <img
              src={receipt.url}
              alt={`Receipt for ${receipt.title}`}
              className="max-h-[70vh] w-auto rounded-xl object-contain"
            />
            <a
              href={receipt.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 hover:underline"
            >
              Open original <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
        )}
      </Modal>
    </div>
  );
}
