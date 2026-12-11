import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { expensesApi } from '@/lib/endpoints';
import { queryKeys } from '@/lib/query-keys';
import type { ExpenseFilter } from '@/types';

export const EXPENSES_PAGE_SIZE = 10;

/** One house, or every house you belong to. */
export type ExpenseScope = { houseId: string } | 'mine';

/**
 * A page of expenses plus the balances over all of them. The server filters
 * and totals, so balances and filter counts are right however many pages there are.
 */
export function useExpenses(scope: ExpenseScope, filter: ExpenseFilter, page: number) {
  const queryClient = useQueryClient();
  const houseId = scope === 'mine' ? null : scope.houseId;

  const list = useQuery({
    queryKey: houseId ? queryKeys.expenses(houseId, filter, page) : queryKeys.myExpenses(filter, page),
    queryFn: async () =>
      (houseId
        ? await expensesApi.list(houseId, page, EXPENSES_PAGE_SIZE, filter)
        : await expensesApi.listMine(page, EXPENSES_PAGE_SIZE, filter)
      ).data.data,
    // Keep the current page on screen while the next one loads
    placeholderData: keepPreviousData,
  });

  const summary = useQuery({
    queryKey: houseId ? queryKeys.expenseSummary(houseId) : queryKeys.myExpenseSummary(),
    queryFn: async () =>
      (houseId ? await expensesApi.summary(houseId) : await expensesApi.summaryMine()).data.data,
  });

  /**
   * After adding or settling: refetch this house's lists and totals, and the
   * all-houses ones. Resolves once the lists on screen have new data.
   */
  const refresh = (changedHouseId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['house', changedHouseId, 'expenses'] }),
      queryClient.invalidateQueries({ queryKey: ['expenses'] }),
    ]);

  return { list, summary, refresh };
}
