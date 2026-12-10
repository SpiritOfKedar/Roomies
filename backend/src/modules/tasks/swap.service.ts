/**
 * =============================================================================
 * Task Swap Service — Business Logic
 * =============================================================================
 * Implements the peer-to-peer chore marketplace state machine.
 *
 * State transitions:
 *   pending → accepted  (receiver accepts)
 *   pending → rejected  (receiver rejects)
 *   pending → canceled  (another swap took one of its tasks, a task left
 *                        'pending' or changed hands, or a party left the house)
 *
 * CRITICAL: task assignment swaps execute inside a Prisma transaction
 * with row-level locking to prevent race conditions.
 * =============================================================================
 */

import { prisma } from '../../shared/db/prisma';
import {
  AppError,
  NotFoundError,
  ForbiddenError,
  ConflictError,
} from '../../shared/utils/app-error';
import * as swapRepo from './swap.repository';
import * as houseService from '../house/house.service';
import { logger } from '../../shared/utils/logger';
import { logTaskActivity } from './task-activity.service';
import { invalidateHouseCache } from '../../shared/cache/redis-cache';

// ---- Service Functions ----

/**
 * List all swaps for a house.
 *
 * @param userId  - The requesting user (must be a house member)
 * @param houseId - The house scope
 * @returns Array of swap records
 */
export async function getSwapsByHouse(userId: string, houseId: string) {
  await houseService.verifyMembership(houseId, userId);

  const { swaps } = await swapRepo.getSwapsByHouse(houseId, 100, 0);

  return swaps;
}

/**
 * Propose a chore swap between two house members.
 *
 * Guards:
 *   - Both tasks must belong to the given house.
 *   - Both tasks must be in 'pending' status.
 *   - requesterId must own offeredTaskId (assignedTo === requesterId).
 *   - receiverId must own requestedTaskId (assignedTo === receiverId).
 *   - requester must be an active member of the house.
 *   - requester and receiver must be different users.
 *   - offeredTaskId and requestedTaskId must be different tasks.
 *
 * @param requesterId     - User proposing the swap
 * @param houseId         - House scope
 * @param receiverId      - User receiving the swap proposal
 * @param offeredTaskId   - The task the requester is willing to give away
 * @param requestedTaskId - The task the requester wants in exchange
 * @returns The created TaskSwap record
 */
export async function proposeSwap(
  requesterId: string,
  houseId: string,
  receiverId: string,
  offeredTaskId: string,
  requestedTaskId: string,
) {
  // 1. Validate unique IDs
  if (requesterId === receiverId) {
    throw new AppError('Cannot propose a swap with yourself', 400);
  }
  if (offeredTaskId === requestedTaskId) {
    throw new AppError('offeredTaskId and requestedTaskId must be different tasks', 400);
  }

  // 2. Verify requester is an active house member
  await houseService.verifyMembership(houseId, requesterId);

  // 3. Fetch both tasks in a single query
  const tasks = await prisma.task.findMany({
    where: { id: { in: [offeredTaskId, requestedTaskId] } },
    select: { id: true, houseId: true, assignedTo: true, status: true, title: true },
  });

  const offeredTask = tasks.find((t) => t.id === offeredTaskId);
  const requestedTask = tasks.find((t) => t.id === requestedTaskId);

  if (!offeredTask) throw NotFoundError('Offered task');
  if (!requestedTask) throw NotFoundError('Requested task');

  // 4. Both tasks must belong to this house
  if (offeredTask.houseId !== houseId) {
    throw new AppError('Offered task does not belong to this house', 400);
  }
  if (requestedTask.houseId !== houseId) {
    throw new AppError('Requested task does not belong to this house', 400);
  }

  // 5. Both tasks must be 'pending'
  if (offeredTask.status !== 'pending') {
    throw new AppError(
      `Offered task is not swappable: current status is '${offeredTask.status}'`,
      400,
    );
  }
  if (requestedTask.status !== 'pending') {
    throw new AppError(
      `Requested task is not swappable: current status is '${requestedTask.status}'`,
      400,
    );
  }

  // 6. Ownership checks
  if (offeredTask.assignedTo !== requesterId) {
    throw ForbiddenError('You can only offer tasks that are assigned to you');
  }
  if (requestedTask.assignedTo !== receiverId) {
    throw new AppError('The requested task is not assigned to the specified receiver', 400);
  }

  // 7. The receiver must still be an active member
  await houseService.verifyMembership(houseId, receiverId).catch(() => {
    throw new AppError('The receiver is not an active member of this house', 400);
  });

  // 8. No duplicate proposal for the same pair of tasks
  const duplicate = await swapRepo.findPendingSwapForPair(offeredTaskId, requestedTaskId);
  if (duplicate) {
    throw ConflictError('A swap for these two tasks is already pending');
  }

  // 9. Create the swap proposal
  const swap = await swapRepo.createSwap({
    houseId,
    requesterId,
    receiverId,
    offeredTaskId,
    requestedTaskId,
  });

  logger.info(
    {
      swapId: swap.id,
      houseId,
      requesterId,
      receiverId,
      offeredTaskId,
      requestedTaskId,
    },
    'Swap proposed',
  );

  return swap;
}

/**
 * Resolve a swap proposal (accept or reject).
 *
 * Only the designated receiver may call this function.
 *
 * accept: Opens a Prisma transaction that atomically:
 *   - Locks the swap row and both task rows (SELECT FOR UPDATE)
 *   - Re-validates the swap is still pending, both tasks are still 'pending',
 *     and each task is still assigned to the person the swap expects
 *   - Swaps their assignedTo fields (deadlines are kept)
 *   - Updates swap status to 'accepted' and cancels other pending swaps
 *     involving either task
 *
 * reject: Moves the swap to 'rejected' only if it is still pending.
 *
 * @param receiverId - The user accepting or rejecting (must match swap.receiverId)
 * @param houseId    - House scope (used to verify swap belongs to this house)
 * @param swapId     - The swap UUID to resolve
 * @param action     - 'accept' | 'reject'
 * @returns The updated TaskSwap record
 */
export async function resolveSwap(
  receiverId: string,
  houseId: string,
  swapId: string,
  action: 'accept' | 'reject',
) {
  // 1. Fetch the swap
  const swap = await swapRepo.findSwapById(swapId);

  if (!swap) throw NotFoundError('Swap');

  // 2. Verify it belongs to this house
  if (swap.houseId !== houseId) {
    throw NotFoundError('Swap');
  }

  // 3. Only the receiver may resolve
  if (swap.receiverId !== receiverId) {
    throw ForbiddenError('Only the swap receiver can resolve this request');
  }

  // 3b. Both parties must still be active members of the house
  await houseService.verifyMembership(houseId, receiverId);
  await houseService.verifyMembership(houseId, swap.requesterId).catch(() => {
    throw ConflictError('The requester is no longer an active member of this house');
  });

  // 4. Only pending swaps can be resolved (fast path; re-checked under lock below)
  if (swap.status !== 'pending') {
    throw ConflictError(`Swap has already been resolved (current status: '${swap.status}')`);
  }

  // 5. Execute the action
  if (action === 'reject') {
    const updated = await swapRepo.resolvePendingSwap(swapId, 'rejected');
    if (!updated) {
      throw ConflictError('Swap has already been resolved');
    }

    logger.info({ swapId, receiverId }, 'Swap rejected');

    await invalidateHouseCache(houseId);

    return updated;
  }

  // action === 'accept' — the transaction locks the swap and both tasks and
  // re-validates status and ownership; it throws a 409 if anything changed.
  const updated = await prisma.$transaction(async (tx) => {
    return swapRepo.acceptSwapInTx(tx, swapId);
  });

  await Promise.all([
    logTaskActivity(swap.offeredTaskId, 'swapped', receiverId, {
      swapId,
      withTaskId: swap.requestedTaskId,
      direction: 'received',
    }),
    logTaskActivity(swap.requestedTaskId, 'swapped', swap.requesterId, {
      swapId,
      withTaskId: swap.offeredTaskId,
      direction: 'received',
    }),
  ]);

  logger.info(
    {
      swapId,
      receiverId,
      offeredTaskId: swap.offeredTaskId,
      requestedTaskId: swap.requestedTaskId,
    },
    'Swap accepted — tasks reassigned',
  );

  await invalidateHouseCache(houseId);

  return updated;
}
