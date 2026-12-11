/**
 * =============================================================================
 * Users Validation Schemas — Zod
 * =============================================================================
 * Input validation for profile edits on /api/users/me.
 * (Recovery and account-deletion schemas live in auth/recovery.schema.ts.)
 * =============================================================================
 */

import { z } from 'zod';

// ---- Update profile ----

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// ---- Change password ----

/**
 * currentPassword is required when the account already has a password.
 * Accounts that only sign in with Google can add one without it.
 */
export const changePasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
