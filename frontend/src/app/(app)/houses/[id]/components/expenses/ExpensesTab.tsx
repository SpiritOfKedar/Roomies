'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { expensesApi } from '@/lib/endpoints';
import type { HouseMember } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useHouseExpenses } from './useHouseExpenses';
import ExpenseSummaryCards from './ExpenseSummaryCards';
import ExpenseList, { expenseMatchesFilter, type ExpenseFilter } from './ExpenseList';
import AddExpenseModal from './AddExpenseModal';
import { HookSidebar } from '@/components/ui/rare/hook-sidebar';
import Loader from '@/components/ui/Loader';
import EmptyState from '@/components/ui/EmptyState';
import { useActionStatus } from '@/hooks/useActionStatus';
import { getApiErrorMessage } from '@/lib/api-error';

interface Props {
  houseId: string;
  members: HouseMember[];
}

const FILTERS: { id: ExpenseFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unsettled', label: 'Unsettled' },
  { id: 'settled', label: 'Settled' },
];

const pageButton =
  'flex size-9 items-center justify-center rounded-lg border border-neutral-200 transition-colors hover:border-neutral-900 disabled:opacity-40 disabled:hover:border-neutral-200';

export default function ExpensesTab({ houseId, members }: Props) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<ExpenseFilter>('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [addTitle, setAddTitle] = useState('');
  const [addAmount, setAddAmount] = useState('');
  const [addReceipt, setAddReceipt] = useState<File | null>(null);
  const addAction = useActionStatus();

  const { expenses, total, pageSize, isLoading, refresh } = useHouseExpenses(houseId, page);
  const pages = Math.ceil(total / pageSize);

  const totalSpending = expenses.reduce((sum, e) => sum + Number(e.amount), 0);
  const youOwe = expenses
    .flatMap((e) => e.splits ?? [])
    .filter((s) => s.owedBy === user?.id && s.status !== 'settled')
    .reduce((sum, s) => sum + Number(s.amount), 0);
  const owedToYou = expenses
    .filter((e) => e.paidBy === user?.id)
    .flatMap((e) => e.splits ?? [])
    .filter((s) => s.owedBy !== user?.id && s.status !== 'settled')
    .reduce((sum, s) => sum + Number(s.amount), 0);

  const counts: Record<ExpenseFilter, number> = {
    all: expenses.length,
    unsettled: expenses.filter((e) => expenseMatchesFilter(e, 'unsettled', user?.id)).length,
    settled: expenses.filter((e) => expenseMatchesFilter(e, 'settled', user?.id)).length,
  };
  const visible = expenses.filter((e) => expenseMatchesFilter(e, filter, user?.id));

  const toggleRow = (id: string) =>
    setExpanded((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('description', addTitle);
      fd.append('amount', addAmount);
      if (addReceipt) fd.append('receipt', addReceipt);
      await addAction.run(() => expensesApi.create(houseId, fd));
      toast.success('Expense added!');
      setShowAdd(false);
      setAddTitle('');
      setAddAmount('');
      setAddReceipt(null);
      refresh();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not add the expense'));
    }
  };

  const handleSettle = async (expenseId: string, splitId: string) => {
    try {
      await expensesApi.settleSplit(houseId, expenseId, splitId);
      toast.success('Marked as settled');
      refresh();
    } catch {
      toast.error('Failed to settle');
    }
  };

  // Same pattern as the Tasks tab: a small pill on phones, a full-width button in the rail on desktop.
  const addButton = (
    <button
      type="button"
      onClick={() => setShowAdd(true)}
      aria-label="Add expense"
      className={
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-900 shadow-sm transition-colors active:bg-neutral-50 ' +
        'md:w-full md:rounded-lg md:border-transparent md:bg-neutral-900 md:px-5 md:py-2.5 md:text-white md:hover:bg-neutral-800'
      }
    >
      <Plus className="size-4" />
      <span className="md:hidden">Add</span>
      <span className="hidden md:inline">Add expense</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-10">
      <aside className="flex shrink-0 flex-col gap-6 md:w-56">
        <ExpenseSummaryCards
          totalSpending={totalSpending}
          owedToYou={owedToYou}
          youOwe={youOwe}
          partial={pages > 1}
        />
        <div className="flex flex-row items-start justify-between gap-4 md:flex-col md:items-stretch md:gap-6">
          <HookSidebar
            label="Show"
            color="#171717"
            items={FILTERS.map((f) => `${f.label} · ${counts[f.id]}`)}
            value={FILTERS.findIndex((f) => f.id === filter)}
            onChange={(i) => setFilter(FILTERS[i].id)}
          />
          {addButton}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {isLoading ? (
          <Loader label="Loading expenses" />
        ) : visible.length === 0 ? (
          filter === 'all' ? (
            <EmptyState
              title="No expenses yet"
              description="Log a bill and Roomies splits it evenly between everyone in the house."
              action={
                <button type="button" className="btn-primary" onClick={() => setShowAdd(true)}>
                  Add expense
                </button>
              }
            />
          ) : (
            <EmptyState
              title={filter === 'unsettled' ? 'Nothing left to settle' : 'Nothing settled yet'}
              description={
                filter === 'unsettled'
                  ? 'Every expense here has been paid back.'
                  : 'Expenses show up here once everyone has paid their share.'
              }
            />
          )
        ) : (
          <ExpenseList
            expenses={visible}
            members={members}
            currentUserId={user?.id}
            expanded={expanded}
            onToggle={toggleRow}
            onSettle={handleSettle}
          />
        )}

        {pages > 1 && (
          <div className="mt-6 flex items-center justify-between">
            <span className="text-sm text-neutral-500">
              Page {page} of {pages} · {total} expenses
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Previous page"
                className={pageButton}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Next page"
                className={pageButton}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                disabled={page === pages}
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <AddExpenseModal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={addTitle}
        amount={addAmount}
        receipt={addReceipt}
        status={addAction.status}
        splitCount={members.filter((m) => m.status === 'active').length}
        onTitleChange={setAddTitle}
        onAmountChange={setAddAmount}
        onReceiptChange={setAddReceipt}
        onSubmit={handleAdd}
      />
    </div>
  );
}
