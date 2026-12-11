/**
 * =============================================================================
 * House Service — Business Logic
 * =============================================================================
 * Handles house creation, joining, and membership validation.
 *
 * Key rules:
 *   - House creator is automatically added as 'admin' member.
 *   - Users cannot join a house they already belong to.
 *   - Membership verification is used by other modules (tasks, voting)
 *     to enforce house-scoped access control.
 * =============================================================================
 */

import { NotFoundError, ConflictError, ForbiddenError, AppError } from '../../shared/utils/app-error';
import * as houseRepo from './house.repository';
import { logger } from '../../shared/utils/logger';
import { prisma } from '../../shared/db/prisma';
import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import {
  cached,
  getCachedMembership,
  setCachedMembership,
  invalidateHouseCache,
  invalidateMembership,
  invalidateUserHouses,
  houseDetailKey,
  userHousesKey,
} from '../../shared/cache/redis-cache';

/**
 * Generate a short, URL-safe invite code (8 chars).
 */
function generateInviteCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase(); // e.g. "A1B2C3D4"
}

// ---- Service Functions ----

/**
 * Create a new house and add the creator as an admin member.
 *
 * Flow:
 *   1. Create the house record.
 *   2. Add the creator as a member with role 'admin'.
 *   3. Return the house with its members.
 *
 * @param userId - The creator's UUID
 * @param name - The house name
 * @returns The created house with members
 */
export async function createHouse(userId: string, name: string) {
  const houseId = await prisma.$transaction(async (tx) => {
    // 1. Create house with invite code
    const house = await tx.house.create({
      data: {
        name,
        createdBy: userId,
        inviteCode: generateInviteCode(),
      },
      select: { id: true },
    });

    // 2. Add creator as admin
    await tx.houseMember.create({
      data: {
        houseId: house.id,
        userId,
        role: 'admin',
      },
    });

    return house.id;
  });

  // 3. Fetch full house with members
  const houseWithMembers = await houseRepo.findHouseWithMembers(houseId);

  logger.info({ houseId, userId }, 'House created');

  await invalidateHouseCache(houseId);
  await invalidateUserHouses(userId);

  return houseWithMembers;
}

/**
 * Join an existing house.
 *
 * Guards:
 *   - House must exist.
 *   - User must not already be a member (409 Conflict).
 *
 * @param userId - The joining user's UUID
 * @param houseId - The house UUID
 * @returns The updated house with members
 */
export async function joinHouse(userId: string, houseId: string) {
  // 1. Verify house exists
  const house = await houseRepo.findHouseById(houseId);
  if (!house) {
    throw NotFoundError('House');
  }

  // 2. Find existing member record
  const existingMember = await prisma.houseMember.findFirst({
    where: { houseId, userId },
  });

  if (existingMember) {
    if (existingMember.status === 'active') {
      throw ConflictError('You are already a member of this house');
    } else if (existingMember.status === 'inactive') {
      await prisma.houseMember.update({
        where: { id: existingMember.id },
        data: { status: 'active' },
      });
    }
  } else {
    // 3. Add as member (handles concurrent 500 crash mapping to 409 gracefully)
    try {
      await houseRepo.addMember(houseId, userId, 'member');
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw ConflictError('You are already a member of this house');
      }
      throw error;
    }
  }

  // 4. Return updated house
  const houseWithMembers = await houseRepo.findHouseWithMembers(houseId);

  logger.info({ houseId, userId }, 'User joined house');

  await invalidateHouseCache(houseId);
  await invalidateMembership(houseId, userId);
  await invalidateUserHouses(userId);

  return houseWithMembers;
}

export async function joinByInviteCode(userId: string, inviteCode: string) {
  const house = await prisma.house.findUnique({
    where: { inviteCode: inviteCode.toUpperCase() },
    select: { id: true },
  });

  if (!house) {
    throw NotFoundError('House with that invite code');
  }

  return joinHouse(userId, house.id);
}

/**
 * Add a member to a house by finding their email.
 * Admin only.
 *
 * @param requestingUserId - The admin user's UUID
 * @param houseId - The house UUID
 * @param email - The email of the user to add
 * @returns The updated house with members
 */
export async function addMemberByEmail(requestingUserId: string, houseId: string, email: string) {
  await verifyAdminRole(houseId, requestingUserId);

  const targetUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (!targetUser) {
    throw NotFoundError('User with that email');
  }

  return joinHouse(targetUser.id, houseId);
}

/**
 * Get a house by ID with its members.
 * Verifies the requesting user is a member of the house.
 *
 * @param userId - The requesting user's UUID
 * @param houseId - The house UUID
 * @returns House with members
 * @throws ForbiddenError if user is not a member
 * @throws NotFoundError if house doesn't exist
 */
export async function getHouse(userId: string, houseId: string) {
  const house = await cached(houseDetailKey(houseId), 120, () => houseRepo.findHouseWithMembers(houseId));
  if (!house) {
    throw NotFoundError('House');
  }

  const isMember = house.members.some((m) => m.userId === userId);
  if (!isMember) {
    throw ForbiddenError('You are not a member of this house');
  }

  return house;
}

/**
 * Get all houses that a user belongs to.
 *
 * @param userId - The user's UUID
 * @returns Array of houses with membership info
 */
export async function getUserHouses(userId: string) {
  return cached(userHousesKey(userId), 120, () => houseRepo.getHousesByUser(userId));
}

/**
 * Verify that a user is an active member of a house.
 * Used by other modules (tasks, voting) for access control.
 *
 * @param houseId - The house UUID
 * @param userId - The user UUID
 * @throws ForbiddenError if user is not an active member
 */
export async function verifyMembership(houseId: string, userId: string): Promise<void> {
  const cachedResult = await getCachedMembership(houseId, userId);
  if (cachedResult === true) return;
  if (cachedResult === false) {
    throw ForbiddenError('You are not an active member of this house');
  }

  const isActive = await houseRepo.isActiveMember(houseId, userId);
  await setCachedMembership(houseId, userId, isActive);

  if (!isActive) {
    throw ForbiddenError('You are not an active member of this house');
  }
}

/**
 * Verify that a user is an active ADMIN of a house.
 * Used by privileged operations (e.g. penalty settlement).
 *
 * @param houseId - The house UUID
 * @param userId - The user UUID
 * @throws ForbiddenError if user is not an active admin of the house
 */
export async function verifyAdminRole(houseId: string, userId: string): Promise<void> {
  const isAdmin = await houseRepo.isActiveAdmin(houseId, userId);
  if (!isAdmin) {
    throw ForbiddenError('Only a house admin can perform this action');
  }
}

/**
 * Update a house member's status (vacation mode / offboarding).
 *
 * Allowed transitions:
 *   active  → on_leave   (Vacation Mode: member is skipped in rotation)
 *   active  → inactive   (Offboarding: member is removed)
 *   on_leave → active    (Return from vacation)
 *
 * In both away states the member's open (pending/disputed) chores are handed
 * to other members — see tasksService.handOffOpenTasksForMember.
 *
 * @param requestingUserId - Must be an active admin of the house
 * @param houseId          - The house UUID
 * @param targetUserId     - The member whose status is being changed
 * @param status           - New status value
 * @returns Updated membership record
 *
 * @throws ForbiddenError  if requester is not admin
 * @throws NotFoundError   if target is not a member of the house
 */
export async function updateMemberStatus(
  requestingUserId: string,
  houseId: string,
  targetUserId: string,
  status: 'active' | 'on_leave' | 'inactive',
): Promise<ReturnType<typeof houseRepo.updateMemberStatus>> {
  const member = await houseRepo.findMemberRecord(houseId, targetUserId);
  if (!member) {
    throw NotFoundError('House member');
  }

  const isSelf = requestingUserId === targetUserId;

  if (isSelf) {
    await verifyMembership(houseId, requestingUserId);
    // Coming back from being away is yours to do; rejoining after leaving is not.
    if (status === 'active' && member.status !== 'on_leave') {
      throw new AppError('Use admin tools to reactivate membership', 400);
    }
    if (status === 'inactive' && member.role === 'admin') {
      const adminCount = await prisma.houseMember.count({
        where: { houseId, role: 'admin', status: 'active', userId: { not: targetUserId } },
      });
      if (adminCount === 0) {
        throw new AppError(
          'You are the only admin. Promote another member before leaving the house.',
          400,
        );
      }
    }
  } else {
    await verifyAdminRole(houseId, requestingUserId);
  }

  const updated = await houseRepo.updateMemberStatus(houseId, targetUserId, status);

  // Their open chores are handed to other members by the controller
  // (tasksService.handOffOpenTasksForMember) once this status change is saved.

  logger.info({ houseId, targetUserId, status, requestingUserId, isSelf }, 'Member status updated');

  await invalidateHouseCache(houseId);
  await invalidateMembership(houseId, targetUserId);

  return updated;
}

// ---- House settings (admin) ----

/** Drop every cached copy of a house: its own keys, and each member's house list. */
async function invalidateHouseForAllMembers(houseId: string, memberIds: string[]): Promise<void> {
  await invalidateHouseCache(houseId);
  await Promise.all(memberIds.map((id) => invalidateUserHouses(id)));
}

async function houseMemberIds(houseId: string): Promise<string[]> {
  const rows = await prisma.houseMember.findMany({ where: { houseId }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

/**
 * Rename a house. Admins only.
 *
 * @returns The updated house with members
 */
export async function updateHouse(requestingUserId: string, houseId: string, data: { name: string }) {
  await verifyAdminRole(houseId, requestingUserId);

  await prisma.house.update({ where: { id: houseId }, data: { name: data.name } });

  logger.info({ houseId, requestingUserId }, 'House renamed');
  await invalidateHouseForAllMembers(houseId, await houseMemberIds(houseId));

  return houseRepo.findHouseWithMembers(houseId);
}

/**
 * Replace the house's invite code, so the old one stops working. Admins only.
 *
 * @returns The updated house with members
 */
export async function regenerateInviteCode(requestingUserId: string, houseId: string) {
  await verifyAdminRole(houseId, requestingUserId);

  // 4 random bytes make a clash very unlikely; retry the rare one.
  for (let attempt = 0; ; attempt++) {
    try {
      await prisma.house.update({ where: { id: houseId }, data: { inviteCode: generateInviteCode() } });
      break;
    } catch (error: unknown) {
      const clash = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      if (!clash || attempt >= 4) throw error;
    }
  }

  logger.info({ houseId, requestingUserId }, 'Invite code regenerated');
  await invalidateHouseForAllMembers(houseId, await houseMemberIds(houseId));

  return houseRepo.findHouseWithMembers(houseId);
}

/**
 * Delete a house and everything in it (chores, turns, expenses, chat, swaps,
 * penalties — all cascade). Admins only. Cannot be undone.
 */
export async function deleteHouse(requestingUserId: string, houseId: string): Promise<void> {
  await verifyAdminRole(houseId, requestingUserId);

  const memberIds = await houseMemberIds(houseId);
  await prisma.house.delete({ where: { id: houseId } });

  logger.info({ houseId, requestingUserId, memberCount: memberIds.length }, 'House deleted');
  await invalidateHouseForAllMembers(houseId, memberIds);
}

/**
 * Make a member an admin, or make an admin a regular member.
 *
 * Only active admins may change roles, removed members cannot be promoted,
 * and the house always keeps at least one active admin.
 */
export async function updateMemberRole(
  requestingUserId: string,
  houseId: string,
  targetUserId: string,
  role: 'admin' | 'member',
): Promise<ReturnType<typeof houseRepo.updateMemberRole>> {
  await verifyAdminRole(houseId, requestingUserId);

  const member = await houseRepo.findMemberRecord(houseId, targetUserId);
  if (!member || member.status === 'inactive') {
    throw NotFoundError('House member');
  }
  if (member.role === role) {
    return member;
  }

  if (role === 'member') {
    const otherAdmins = await prisma.houseMember.count({
      where: { houseId, role: 'admin', status: 'active', userId: { not: targetUserId } },
    });
    if (otherAdmins === 0) {
      throw new AppError('A house needs at least one admin. Make someone else an admin first.', 400);
    }
  }

  const updated = await houseRepo.updateMemberRole(houseId, targetUserId, role);

  logger.info({ houseId, targetUserId, role, requestingUserId }, 'Member role updated');

  await invalidateHouseCache(houseId);
  await invalidateMembership(houseId, targetUserId);

  return updated;
}
