/**
 * =============================================================================
 * Users Service — Business Logic
 * =============================================================================
 * Thin service layer for user-related operations that don't fall
 * under authentication (those live in auth.service.ts).
 *
 * Profile retrieval and edits (name, password) and account deletion.
 * =============================================================================
 */

import { NotFoundError, UnauthorizedError } from '../../shared/utils/app-error';
import { prisma } from '../../shared/db/prisma';
import { comparePassword, hashPassword } from '../../shared/utils/hash';
import {
  cached,
  invalidateHouseCache,
  invalidateUserHouses,
  invalidateUserProfile,
  userProfileKey,
} from '../../shared/cache/redis-cache';
import * as usersRepo from './users.repository';
import { issueAuthTokens } from '../auth/auth.service';
import type { SafeUser } from './users.repository';

/**
 * Get a user's profile by their UUID.
 * Throws 404 if the user does not exist.
 *
 * @param userId - The user's UUID
 * @returns Safe user record (no password hash)
 */
export async function getUserProfile(userId: string): Promise<SafeUser> {
  const user = await cached(userProfileKey(userId), 60, () => usersRepo.findUserById(userId));
  if (!user) {
    throw NotFoundError('User');
  }
  return user;
}

/**
 * Change the user's display name.
 *
 * Names also appear inside cached house data (member lists), so those caches
 * are dropped for every house the user is in and for each housemate's house list.
 */
export async function updateProfile(userId: string, data: { name: string }): Promise<SafeUser> {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { name: data.name },
    select: { id: true, name: true, email: true, status: true, avatarUrl: true, createdAt: true },
  });

  await invalidateUserProfile(userId);
  const memberships = await prisma.houseMember.findMany({ where: { userId }, select: { houseId: true } });
  const houseIds = memberships.map((m) => m.houseId);
  const housemates = await prisma.houseMember.findMany({
    where: { houseId: { in: houseIds } },
    select: { userId: true },
    distinct: ['userId'],
  });
  await Promise.all([
    ...houseIds.map((id) => invalidateHouseCache(id)),
    ...housemates.map((m) => invalidateUserHouses(m.userId)),
  ]);

  return user;
}

/**
 * Change (or, for Google-only accounts, add) the user's password.
 *
 * Every existing session is signed out, then a fresh one is issued for the
 * device that made the change so the user stays signed in here.
 *
 * @throws UnauthorizedError if the account has a password and currentPassword is missing or wrong
 */
export async function changePassword(
  userId: string,
  currentPassword: string | undefined,
  newPassword: string,
  meta: { userAgent?: string; ipAddress?: string } = {},
): Promise<{ accessToken: string; refreshToken: string }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status === 'deleted') throw NotFoundError('User');

  if (user.passwordHash) {
    if (!currentPassword) throw UnauthorizedError('Current password is required');
    if (!(await comparePassword(currentPassword, user.passwordHash))) {
      throw UnauthorizedError('Incorrect password');
    }
  }

  await usersRepo.updateUserPassword(userId, await hashPassword(newPassword));
  await usersRepo.revokeAllRefreshTokens(userId);

  return issueAuthTokens(userId, meta);
}

/**
 * Delete (anonymize) the authenticated user's account.
 * Hard deletion would break FKs on expense/task history, so the row is scrubbed
 * of PII and credentials and marked `deleted` (login rejects non-active users).
 */
export async function deleteAccount(userId: string, currentPassword?: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status === 'deleted') throw NotFoundError('User');

  if (user.passwordHash) {
    if (!currentPassword) throw UnauthorizedError('Current password is required');
    if (!(await comparePassword(currentPassword, user.passwordHash))) {
      throw UnauthorizedError('Incorrect password');
    }
  }

  await prisma.$transaction([
    prisma.refreshToken.deleteMany({ where: { userId } }),
    prisma.userSecurityQuestion.deleteMany({ where: { userId } }),
    prisma.passwordResetToken.deleteMany({ where: { userId } }),
    prisma.user.update({
      where: { id: userId },
      data: {
        name: 'Deleted user',
        email: `deleted+${userId}@deleted.roomies.invalid`,
        passwordHash: null,
        googleId: null,
        avatarUrl: null,
        status: 'deleted',
      },
    }),
  ]);
  await invalidateUserHouses(userId);
}
