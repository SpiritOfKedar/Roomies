'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { housesApi } from '@/lib/endpoints';
import Loader from '@/components/ui/Loader';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import ExpensesView from '../houses/[id]/components/expenses/ExpensesView';

/** Every expense in every house you belong to, with the same view as a house's Expenses tab. */
export default function ExpensesPage() {
  // Same query (and cache) as the sidebar and the Houses page.
  const housesQ = useQuery({
    queryKey: ['houses'],
    queryFn: async () => (await housesApi.list()).data.data ?? [],
  });
  const houses = housesQ.data ?? [];

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Expenses</h1>
        <p className="mt-1 text-sm text-neutral-500">
          {houses.length > 1 ? 'Shared costs across all your houses.' : 'Shared costs in your house.'}
        </p>
      </header>

      {housesQ.isError && !housesQ.data ? (
        <div className="glass rounded-2xl">
          <ErrorState
            title="Couldn't load your houses"
            onRetry={() => housesQ.refetch()}
            retrying={housesQ.isFetching}
          />
        </div>
      ) : housesQ.isLoading ? (
        <Loader label="Loading expenses" showLabel />
      ) : houses.length === 0 ? (
        <EmptyState
          title="You're not in a house yet"
          description="Create or join a house, then log what you pay for and Roomies splits it."
          action={<Link href="/dashboard" className="btn-primary">Go to houses</Link>}
        />
      ) : (
        <div className="glass rounded-2xl p-6">
          <ExpensesView scope="mine" houses={houses} />
        </div>
      )}
    </div>
  );
}
