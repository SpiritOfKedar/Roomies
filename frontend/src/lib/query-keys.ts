import type { ExpenseFilter } from '@/types';

export const queryKeys = {
  houseDashboard: (houseId: string, statusFilter: 'active' | 'all' = 'active') =>
    ['house', houseId, 'dashboard', statusFilter] as const,
  /** Everything under ['house', id, 'expenses'] is refetched after an expense changes */
  expenses: (houseId: string, filter: ExpenseFilter, page: number) =>
    ['house', houseId, 'expenses', 'list', filter, page] as const,
  expenseSummary: (houseId: string) => ['house', houseId, 'expenses', 'summary'] as const,
  /** Across all your houses; everything under ['expenses'] is refetched after an expense changes */
  myExpenses: (filter: ExpenseFilter, page: number) => ['expenses', 'list', filter, page] as const,
  myExpenseSummary: () => ['expenses', 'summary'] as const,
  leaderboard: (houseId: string) => ['house', houseId, 'leaderboard'] as const,
  swaps: (houseId: string) => ['house', houseId, 'swaps'] as const,
  penalties: (houseId: string) => ['house', houseId, 'penalties'] as const,
  messages: (houseId: string) => ['house', houseId, 'messages'] as const,
  choreThread: (choreId: string) => ['chore', choreId, 'thread'] as const,
  taskVotes: (taskId: string) => ['task', taskId, 'votes'] as const,
};
