'use client';

import { AnimatedCounter } from '@/components/ui/rare/animated-counter';
import { formatINR } from '@/lib/currency';
import type { ExpenseSummary } from '@/types';

interface Props {
  /** Totals over every expense in scope, from the server */
  summary?: ExpenseSummary;
  /** Couldn't load the totals */
  failed?: boolean;
  onRetry?: () => void;
  /** Label for the spend line, e.g. "House spent" */
  spentLabel: string;
}

const decimalsFor = (n: number) => (Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2);

/** Placeholder bar while the totals load, so nothing reads as ₹0 before it's known. */
function Pending({ className }: { className: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-md bg-neutral-200/80 ${className}`} />;
}

/** Your net position in one number, with the two sides and the total spend underneath. */
export default function ExpenseSummaryCards({ summary, failed = false, onRetry, spentLabel }: Props) {
  if (failed && !summary) {
    return (
      <div role="alert">
        <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Your balance</p>
        <p className="mt-1 text-sm text-neutral-600">Couldn&apos;t load your balance.</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="mt-2 text-sm font-semibold text-neutral-900 underline-offset-2 hover:underline">
            Try again
          </button>
        )}
      </div>
    );
  }

  const net = summary ? Math.round((summary.owedToYou - summary.youOwe) * 100) / 100 : 0;
  const headline = !summary ? 'Your balance' : net > 0 ? 'You are owed' : net < 0 ? 'You owe' : 'Your balance';

  return (
    <div aria-busy={!summary || undefined}>
      <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">{headline}</p>
      {!summary ? (
        <Pending className="mt-2 h-8 w-28" />
      ) : net === 0 ? (
        <p className="mt-1 text-2xl font-extrabold tracking-tight text-neutral-900">Settled up</p>
      ) : (
        <AnimatedCounter
          value={Math.abs(net)}
          prefix="₹"
          grouping="indian"
          decimals={decimalsFor(net)}
          className={`mt-1 text-3xl font-extrabold tracking-tight ${net > 0 ? 'text-emerald-600' : 'text-red-600'}`}
        />
      )}

      <dl className="mt-4 space-y-1.5 border-t border-neutral-100 pt-4 text-sm">
        {[
          { label: 'Owed to you', value: summary?.owedToYou },
          { label: 'You owe', value: summary?.youOwe },
          { label: spentLabel, value: summary?.totalSpent },
        ].map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3">
            <dt className="text-neutral-500">{row.label}</dt>
            <dd className="font-semibold tabular-nums text-neutral-900">
              {row.value === undefined ? <Pending className="h-4 w-14" /> : formatINR(row.value)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
