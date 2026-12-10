'use client';

import { AnimatedCounter } from '@/components/ui/rare/animated-counter';
import { formatINR } from '@/lib/currency';

interface Props {
  totalSpending: number;
  owedToYou: number;
  youOwe: number;
  /** True when the totals only cover the page on screen */
  partial: boolean;
}

const decimalsFor = (n: number) => (Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2);

/** Your net position in one number, with the two sides and the house total underneath. */
export default function ExpenseSummaryCards({ totalSpending, owedToYou, youOwe, partial }: Props) {
  const net = Math.round((owedToYou - youOwe) * 100) / 100;
  const headline = net > 0 ? 'You are owed' : net < 0 ? 'You owe' : 'Your balance';

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">{headline}</p>
      {net === 0 ? (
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
        <div className="flex justify-between gap-3">
          <dt className="text-neutral-500">Owed to you</dt>
          <dd className="font-semibold tabular-nums text-neutral-900">{formatINR(owedToYou)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-neutral-500">You owe</dt>
          <dd className="font-semibold tabular-nums text-neutral-900">{formatINR(youOwe)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-neutral-500">{partial ? 'Spent (this page)' : 'House spent'}</dt>
          <dd className="font-semibold tabular-nums text-neutral-900">{formatINR(totalSpending)}</dd>
        </div>
      </dl>
    </div>
  );
}
