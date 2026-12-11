/**
 * =============================================================================
 * Expense Repository — Database Access Layer
 * =============================================================================
 * Isolates all Prisma queries for the `expenses` and `expense_splits` tables.
 * No business logic — pure data access.
 * =============================================================================
 */

import { prisma } from '../../shared/db/prisma';
import { Prisma } from '@prisma/client';

// ---- Shared select shapes ----

const expenseSelect = {
  id: true,
  houseId: true,
  paidBy: true,
  amount: true,
  description: true,
  receiptUrl: true,
  createdAt: true,
  payer: { select: { id: true, name: true } },
  splits: {
    select: {
      id: true,
      owedBy: true,
      amount: true,
      status: true,
      createdAt: true,
      user: { select: { id: true, name: true } },
    },
  },
} as const;

const splitSelect = {
  id: true,
  expenseId: true,
  owedBy: true,
  amount: true,
  status: true,
  createdAt: true,
  expense: {
    select: {
      id: true,
      houseId: true,
      paidBy: true,
      description: true,
    },
  },
  user: { select: { id: true, name: true } },
} as const;

export type ExpenseRecord = Prisma.ExpenseGetPayload<{ select: typeof expenseSelect }>;
export type SplitRecord = Prisma.ExpenseSplitGetPayload<{ select: typeof splitSelect }>;

// ---- Repository Functions ----

/**
 * Create an expense and all of its splits inside a transaction.
 *
 * The payer's own split is pre-marked 'settled' (they fronted the cash).
 * All other members receive an 'unpaid' split.
 *
 * @param tx          - Prisma transaction client
 * @param houseId     - House scope
 * @param paidBy      - User who paid
 * @param amount      - Total expense amount (Decimal-safe string)
 * @param description - Human-readable description
 * @param receiptUrl  - Optional proof of purchase URL
 * @param memberIds   - All active member IDs (including payer)
 * @param splitAmount - Per-person share (pre-computed by service)
 * @returns The created expense with its splits
 */
export async function createExpenseWithSplits(
  tx: Prisma.TransactionClient,
  data: {
    houseId: string;
    paidBy: string;
    amount: Prisma.Decimal | number;
    description: string;
    receiptUrl?: string;
    /** One share per active member (payer included); amounts sum to `amount`. */
    splits: { owedBy: string; amount: Prisma.Decimal }[];
  },
): Promise<ExpenseRecord> {
  const expense = await tx.expense.create({
    data: {
      houseId: data.houseId,
      paidBy: data.paidBy,
      amount: data.amount,
      description: data.description,
      receiptUrl: data.receiptUrl ?? null,
      splits: {
        create: data.splits.map((s) => ({
          owedBy: s.owedBy,
          amount: s.amount,
          // Payer's own share is already settled — they fronted the money
          status: s.owedBy === data.paidBy ? 'settled' : 'unpaid',
        })),
      },
    },
    select: expenseSelect,
  });

  return expense;
}

/**
 * Find an expense split by ID, including its parent expense (for house verification).
 */
export async function findSplitById(splitId: string): Promise<SplitRecord | null> {
  return prisma.expenseSplit.findUnique({
    where: { id: splitId },
    select: splitSelect,
  });
}

/**
 * Settle an expense split (unpaid → settled).
 * Uses updateMany so a concurrent settlement is a no-op (not an error at DB layer).
 * Returns the updated record, or null if it was already settled.
 */
export async function settleSplit(splitId: string): Promise<SplitRecord | null> {
  const { count } = await prisma.expenseSplit.updateMany({
    where: { id: splitId, status: 'unpaid' },
    data: { status: 'settled' },
  });

  if (count === 0) return null; // Already settled

  return prisma.expenseSplit.findUnique({
    where: { id: splitId },
    select: splitSelect,
  });
}

export type ExpenseFilter = 'all' | 'unsettled' | 'settled';

/**
 * Expenses where money involving the viewer is still owed.
 * The payer's own share is always pre-settled, so "any unpaid share" on an
 * expense you paid means someone still owes you.
 */
function unsettledWhere(userId: string): Prisma.ExpenseWhereInput {
  return {
    OR: [
      // You paid and someone hasn't paid you back
      { paidBy: userId, splits: { some: { status: 'unpaid' } } },
      // You owe a share and haven't paid it
      { paidBy: { not: userId }, splits: { some: { owedBy: userId, status: 'unpaid' } } },
      // You're not part of it, but someone still owes the payer
      { paidBy: { not: userId }, splits: { none: { owedBy: userId }, some: { status: 'unpaid' } } },
    ],
  };
}

function filterWhere(filter: ExpenseFilter, userId: string): Prisma.ExpenseWhereInput {
  if (filter === 'unsettled') return unsettledWhere(userId);
  if (filter === 'settled') return { NOT: unsettledWhere(userId) };
  return {};
}

/**
 * Get paginated expenses across one or more houses, most-recent first,
 * filtered from the viewer's side (see unsettledWhere).
 */
export async function listExpenses(
  houseIds: string[],
  userId: string,
  filter: ExpenseFilter,
  limit: number,
  offset: number,
): Promise<{ expenses: ExpenseRecord[]; total: number }> {
  const where: Prisma.ExpenseWhereInput = {
    AND: [{ houseId: { in: houseIds } }, filterWhere(filter, userId)],
  };
  const [expenses, total] = await prisma.$transaction([
    prisma.expense.findMany({
      where,
      select: expenseSelect,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.expense.count({ where }),
  ]);

  return { expenses, total };
}

/**
 * Totals over every expense in the given houses (not just one page):
 * what the houses spent, what others owe the viewer, what the viewer owes,
 * and how many expenses each filter would list.
 */
export async function getExpenseTotals(houseIds: string[], userId: string) {
  const inHouses: Prisma.ExpenseWhereInput = { houseId: { in: houseIds } };
  const [spent, owedToYou, youOwe, all, unsettled] = await prisma.$transaction([
    prisma.expense.aggregate({ where: inHouses, _sum: { amount: true } }),
    prisma.expenseSplit.aggregate({
      where: { status: 'unpaid', owedBy: { not: userId }, expense: { ...inHouses, paidBy: userId } },
      _sum: { amount: true },
    }),
    prisma.expenseSplit.aggregate({
      where: { status: 'unpaid', owedBy: userId, expense: { ...inHouses, paidBy: { not: userId } } },
      _sum: { amount: true },
    }),
    prisma.expense.count({ where: inHouses }),
    prisma.expense.count({ where: { AND: [inHouses, unsettledWhere(userId)] } }),
  ]);

  return {
    totalSpent: spent._sum.amount ?? new Prisma.Decimal(0),
    owedToYou: owedToYou._sum.amount ?? new Prisma.Decimal(0),
    youOwe: youOwe._sum.amount ?? new Prisma.Decimal(0),
    counts: { all, unsettled, settled: all - unsettled },
  };
}

/**
 * IDs of the houses where the user is an active member (the same rule as
 * the house list and verifyMembership).
 */
export async function getActiveHouseIds(userId: string): Promise<string[]> {
  const rows = await prisma.houseMember.findMany({
    where: { userId, status: 'active' },
    select: { houseId: true },
  });
  return rows.map((r) => r.houseId);
}
