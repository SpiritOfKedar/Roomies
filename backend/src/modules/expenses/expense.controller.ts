/**
 * =============================================================================
 * Expense Controller — HTTP Handler Layer
 * =============================================================================
 * Thin controller for expense ledger endpoints.
 * Delegates all business logic to expense.service.ts.
 *
 * File uploads:
 *   POST /api/houses/:id/expenses accepts an optional 'receipt' image field.
 *   If present, the file is uploaded via storage.uploadImage and the
 *   resulting URL overwrites any body.receiptUrl value.
 * =============================================================================
 */

import { Request, Response } from 'express';
import { sendSuccess, sendPaginated } from '../../shared/utils/api-response';
import { uploadImage } from '../../shared/utils/storage';
import * as expenseService from './expense.service';
import type {
  HouseIdParams,
  SplitParams,
  CreateExpenseInput,
  ListExpensesQuery,
} from './expense.schema';

/**
 * POST /api/houses/:id/expenses
 *
 * Create a shared expense and generate equal splits for all active members.
 * Accepts multipart/form-data with an optional 'receipt' image file.
 */
export async function createExpense(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;
  const { amount, description, receiptUrl: bodyReceiptUrl } = req.body as CreateExpenseInput;

  // Prefer uploaded file; fall back to explicit URL in body
  let receiptUrl: string | undefined = bodyReceiptUrl;
  if (req.file) {
    receiptUrl = await uploadImage(req.file.buffer, req.file.mimetype);
  }

  const expense = await expenseService.createExpense(
    userId,
    houseId,
    amount,
    description,
    receiptUrl,
  );

  sendSuccess(res, expense, 201);
}

/**
 * GET /api/houses/:id/expenses?filter=all|unsettled|settled
 *
 * Retrieve a paginated list of house expenses (most-recent first).
 */
export async function getExpenses(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;
  const { limit, offset, filter } = req.query as unknown as ListExpensesQuery;

  const result = await expenseService.getExpensesByHouse(userId, houseId, limit, offset, filter);

  sendPaginated(res, result.expenses, result.total, result.limit, result.offset);
}

/**
 * GET /api/houses/:id/expenses/summary
 *
 * Balances over all of the house's expenses, for the viewer.
 */
export async function getExpenseSummary(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;

  sendSuccess(res, await expenseService.getExpenseSummary(userId, houseId));
}

/**
 * GET /api/expenses?filter=all|unsettled|settled
 *
 * Expenses across every house the viewer belongs to (most-recent first).
 */
export async function getMyExpenses(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { limit, offset, filter } = req.query as unknown as ListExpensesQuery;

  const result = await expenseService.getMyExpenses(userId, limit, offset, filter);

  sendPaginated(res, result.expenses, result.total, result.limit, result.offset);
}

/**
 * GET /api/expenses/summary
 *
 * Balances across every house the viewer belongs to.
 */
export async function getMyExpenseSummary(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;

  sendSuccess(res, await expenseService.getMyExpenseSummary(userId));
}

/**
 * POST /api/houses/:id/expenses/splits/:splitId/settle
 *
 * Mark an individual expense split as settled.
 * Callable by the member who owes the split OR the expense payer.
 */
export async function settleExpenseSplit(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId, splitId } = req.params as unknown as SplitParams;

  const split = await expenseService.settleExpenseSplit(userId, houseId, splitId);

  sendSuccess(res, split);
}
