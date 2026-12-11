/**
 * =============================================================================
 * Users Routes
 * =============================================================================
 * All user-related endpoints. Protected by JWT authentication.
 *
 * Routes:
 *   GET   /api/users/me          → Get authenticated user's profile
 *   PATCH /api/users/me          → Change display name
 *   POST  /api/users/me/password → Change (or add) password
 * =============================================================================
 */

import { Router } from 'express';
import { requireAuth } from '../../shared/middleware/require-auth';
import { asyncHandler } from '../../shared/middleware/async-handler';
import { validate } from '../../shared/middleware/validate';
import {
  setSecurityQuestionsSchema,
  deleteSecurityQuestionsSchema,
  deleteAccountSchema,
} from '../auth/recovery.schema';
import { updateProfileSchema, changePasswordSchema } from './users.schema';
import * as usersController from './users.controller';

const router = Router();

/**
 * GET /api/users/me
 * Returns the logged-in user's profile.
 * Protected — requires valid access token.
 */
router.get('/me', requireAuth, asyncHandler(usersController.getMe));

/**
 * PATCH /api/users/me
 * Change the display name.
 */
router.patch(
  '/me',
  requireAuth,
  validate({ body: updateProfileSchema }),
  asyncHandler(usersController.updateProfile),
);

/**
 * POST /api/users/me/password
 * Change (or add) the password; other sessions are signed out.
 */
router.post(
  '/me/password',
  requireAuth,
  validate({ body: changePasswordSchema }),
  asyncHandler(usersController.changePassword),
);

router.get('/me/recovery', requireAuth, asyncHandler(usersController.getRecoveryStatus));

router.put(
  '/me/security-questions',
  requireAuth,
  validate({ body: setSecurityQuestionsSchema }),
  asyncHandler(usersController.setSecurityQuestions),
);

router.delete(
  '/me/security-questions',
  requireAuth,
  validate({ body: deleteSecurityQuestionsSchema }),
  asyncHandler(usersController.deleteSecurityQuestions),
);

router.delete(
  '/me',
  requireAuth,
  validate({ body: deleteAccountSchema }),
  asyncHandler(usersController.deleteAccount),
);

export default router;
