/**
 * =============================================================================
 * Expense Routes
 * =============================================================================
 * Expense ledger endpoints. All protected by JWT authentication.
 * Mounted at /api/houses/:id/expenses
 *
 *   POST /api/houses/:id/expenses                            → createExpense
 *   GET  /api/houses/:id/expenses                            → getExpenses
 *   GET  /api/houses/:id/expenses/summary                    → getExpenseSummary
 *   POST /api/houses/:id/expenses/splits/:splitId/settle     → settleExpenseSplit
 *   GET  /api/expenses, /api/expenses/summary                → myExpenseRoutes
 * =============================================================================
 */

import { Router } from 'express';
import { imageUpload } from '../../shared/middleware/image-upload';
import { requireAuth } from '../../shared/middleware/require-auth';
import { validate } from '../../shared/middleware/validate';
import { asyncHandler } from '../../shared/middleware/async-handler';
import * as expenseController from './expense.controller';
import {
  houseIdParamsSchema,
  splitParamsSchema,
  createExpenseSchema,
  listExpensesQuerySchema,
} from './expense.schema';

/**
 * Multer — in-memory storage for receipt images.
 * Field name: 'receipt'  |  Limit: 5 MB  |  Images only
 */
const upload = imageUpload;

export const expenseRoutes = Router({ mergeParams: true });

expenseRoutes.use(requireAuth);

/**
 * POST /api/houses/:id/expenses
 * Create a shared expense. Accepts multipart/form-data with optional 'receipt' field.
 */
expenseRoutes.post(
  '/',
  upload.single('receipt'),
  validate({ params: houseIdParamsSchema, body: createExpenseSchema }),
  asyncHandler(expenseController.createExpense),
);

/**
 * GET /api/houses/:id/expenses?filter=all|unsettled|settled
 * Paginated list of house expenses.
 */
expenseRoutes.get(
  '/',
  validate({ params: houseIdParamsSchema, query: listExpensesQuerySchema }),
  asyncHandler(expenseController.getExpenses),
);

/**
 * GET /api/houses/:id/expenses/summary
 * Balances over all of the house's expenses (not one page).
 */
expenseRoutes.get(
  '/summary',
  validate({ params: houseIdParamsSchema }),
  asyncHandler(expenseController.getExpenseSummary),
);

/**
 * POST /api/houses/:id/expenses/splits/:splitId/settle
 * Settle an individual expense split.
 */
expenseRoutes.post(
  '/splits/:splitId/settle',
  validate({ params: splitParamsSchema }),
  asyncHandler(expenseController.settleExpenseSplit),
);

/**
 * The viewer's expenses across every house they belong to.
 * Mounted at /api/expenses
 *
 *   GET /api/expenses           → getMyExpenses (paginated, filterable)
 *   GET /api/expenses/summary   → getMyExpenseSummary
 */
export const myExpenseRoutes = Router();

myExpenseRoutes.use(requireAuth);

myExpenseRoutes.get(
  '/',
  validate({ query: listExpensesQuerySchema }),
  asyncHandler(expenseController.getMyExpenses),
);

myExpenseRoutes.get('/summary', asyncHandler(expenseController.getMyExpenseSummary));
