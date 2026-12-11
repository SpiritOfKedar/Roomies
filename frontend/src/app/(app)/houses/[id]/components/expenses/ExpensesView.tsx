'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { expensesApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import type { Expense, ExpenseFilter, House } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { HookSidebar } from '@/components/ui/rare/hook-sidebar';
import Loader from '@/components/ui/Loader';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import { cn } from '@/lib/utils';
import { EXPENSES_PAGE_SIZE, useExpenses, type ExpenseScope } from './useExpenses';
import ExpenseSummaryCards from './ExpenseSummaryCards';
import ExpenseList from './ExpenseList';
import AddExpenseModal from './AddExpenseModal';

interface Props {
  /** One house, or every house you belong to */
  scope: ExpenseScope;
  /** Houses an expense can be added to: the house itself, or all of yours */
  houses: House[];
}

const FILTERS: { id: ExpenseFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unsettled', label: 'Unsettled' },
  { id: 'settled', label: 'Settled' },
];

const pageButton =
  'flex size-9 items-center justify-center rounded-lg border border-neutral-200 transition-colors hover:border-neutral-900 disabled:opacity-40 disabled:hover:border-neutral-200';

/**
 * Balances, filter and the expense list. Used by a house's Expenses tab and by
 * the Expenses page (all your houses), so both look and behave the same.
 */
export default function ExpensesView({ scope, houses }: Props) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<ExpenseFilter>('all');
  const [showAdd, setShowAdd] = useState(false);

  const { list, summary, refresh } = useExpenses(scope, filter, page);
  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / EXPENSES_PAGE_SIZE));
  const multiHouse = scope === 'mine' && houses.length > 1;
  const houseNames = new Map(houses.map((h) => [h.id, h.name]));

  // A settle can empty the last page of a filter; step back to a page that has rows.
  useEffect(() => {
    if (list.data && !list.isPlaceholderData && items.length === 0 && page > 1) {
      setPage(Math.max(1, Math.ceil(list.data.total / EXPENSES_PAGE_SIZE)));
    }
  }, [list.data, list.isPlaceholderData, items.length, page]);

  const changeFilter = (next: ExpenseFilter) => {
    setFilter(next);
    setPage(1);
  };

  const settle = async (expense: Expense, splitId: string) => {
    try {
      await expensesApi.settleSplit(expense.houseId, expense.id, splitId);
      toast.success('Marked as paid back');
      // Wait for the refetch, so the button can't be pressed again on stale data.
      await refresh(expense.houseId);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not mark it as paid back'));
    }
  };

  const counts = summary.data?.counts;
  const addDisabled = houses.length === 0;

  // Same pattern as the Tasks tab: a small pill on phones, a full-width button in the rail on desktop.
  const addButton = (
    <button
      type="button"
      onClick={() => setShowAdd(true)}
      disabled={addDisabled}
      aria-label="Add expense"
      className={
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full glass-chip px-3.5 py-2 text-sm font-semibold text-neutral-900 transition-colors active:bg-neutral-50 disabled:opacity-50 ' +
        'md:w-full md:rounded-lg md:border-transparent md:bg-neutral-900 md:before:hidden md:after:hidden md:px-5 md:py-2.5 md:text-white md:hover:bg-neutral-800'
      }
    >
      <Plus className="size-4" aria-hidden />
      <span className="md:hidden">Add</span>
      <span className="hidden md:inline">Add expense</span>
    </button>
  );

  const body = (() => {
    if (list.isError && !list.data) {
      return (
        <ErrorState
          title="Couldn't load expenses"
          onRetry={() => list.refetch()}
          retrying={list.isFetching}
        />
      );
    }
    if (list.isLoading) return <Loader label="Loading expenses" />;
    if (items.length === 0) {
      if (filter !== 'all') {
        return (
          <EmptyState
            title={filter === 'unsettled' ? 'Nothing left to settle' : 'Nothing settled yet'}
            description={
              filter === 'unsettled'
                ? 'Nobody owes you, and you don’t owe anyone.'
                : 'Expenses show up here once everyone involved has been paid back.'
            }
          />
        );
      }
      return (
        <EmptyState
          title="No expenses yet"
          description="Log a bill and Roomies splits it evenly between everyone in the house."
          action={
            !addDisabled && (
              <button type="button" className="btn-primary" onClick={() => setShowAdd(true)}>
                Add expense
              </button>
            )
          }
        />
      );
    }
    return (
      <div className={cn('transition-opacity', list.isPlaceholderData && 'opacity-60')} aria-busy={list.isPlaceholderData || undefined}>
        <ExpenseList
          expenses={items}
          currentUserId={user?.id}
          houseNameOf={multiHouse ? (id) => houseNames.get(id) : undefined}
          onSettle={settle}
        />
      </div>
    );
  })();

  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-10">
      <aside className="flex shrink-0 flex-col gap-6 md:w-56">
        <ExpenseSummaryCards
          summary={summary.data}
          failed={summary.isError}
          onRetry={() => summary.refetch()}
          spentLabel={scope === 'mine' ? (houses.length > 1 ? 'Your houses spent' : 'House spent') : 'House spent'}
        />
        <div className="flex flex-row items-start justify-between gap-4 md:flex-col md:items-stretch md:gap-6">
          <HookSidebar
            label="Show"
            color="#171717"
            items={FILTERS.map((f) => (counts ? `${f.label} · ${counts[f.id]}` : f.label))}
            value={FILTERS.findIndex((f) => f.id === filter)}
            onChange={(i) => changeFilter(FILTERS[i].id)}
          />
          {addButton}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {body}

        {pages > 1 && items.length > 0 && (
          <div className="mt-6 flex items-center justify-between">
            <span className="text-sm text-neutral-500">
              Page {page} of {pages} · {total} {total === 1 ? 'expense' : 'expenses'}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Previous page"
                className={pageButton}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Next page"
                className={pageButton}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                disabled={page >= pages}
              >
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
          </div>
        )}
      </div>

      <AddExpenseModal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        houses={houses}
        defaultHouseId={scope === 'mine' ? undefined : scope.houseId}
        onAdded={(houseId) => {
          setPage(1);
          void refresh(houseId);
        }}
      />
    </div>
  );
}
