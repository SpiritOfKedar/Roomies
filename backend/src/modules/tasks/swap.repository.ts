/**
 * =============================================================================
 * Task Swap Repository — Database Access Layer
 * =============================================================================
 * Isolates all Prisma queries for the `task_swaps` table.
 * =============================================================================
 */

import { prisma } from '../../shared/db/prisma';
import { Prisma } from '@prisma/client';
import { ConflictError } from '../../shared/utils/app-error';

// ---- Shared select shape ----

const swapSelect = {
  id: true,
  houseId: true,
  requesterId: true,
  receiverId: true,
  offeredTaskId: true,
  requestedTaskId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  requester: { select: { id: true, name: true } },
  receiver: { select: { id: true, name: true } },
  offeredTask: { select: { id: true, title: true, assignedTo: true, status: true } },
  requestedTask: { select: { id: true, title: true, assignedTo: true, status: true } },
} as const;

export type SwapRecord = Prisma.TaskSwapGetPayload<{ select: typeof swapSelect }>;

// ---- Repository Functions ----

/**
 * Create a new swap proposal.
 */
export async function createSwap(data: {
  houseId: string;
  requesterId: string;
  receiverId: string;
  offeredTaskId: string;
  requestedTaskId: string;
}): Promise<SwapRecord> {
  return prisma.taskSwap.create({
    data: {
      houseId: data.houseId,
      requesterId: data.requesterId,
      receiverId: data.receiverId,
      offeredTaskId: data.offeredTaskId,
      requestedTaskId: data.requestedTaskId,
    },
    select: swapSelect,
  });
}

/**
 * Find a pending proposal for exactly this pair of tasks, in either direction.
 */
export async function findPendingSwapForPair(
  offeredTaskId: string,
  requestedTaskId: string,
): Promise<{ id: string } | null> {
  return prisma.taskSwap.findFirst({
    where: {
      status: 'pending',
      OR: [
        { offeredTaskId, requestedTaskId },
        { offeredTaskId: requestedTaskId, requestedTaskId: offeredTaskId },
      ],
    },
    select: { id: true },
  });
}

/**
 * Find a swap by ID including related task details.
 */
export async function findSwapById(swapId: string): Promise<SwapRecord | null> {
  return prisma.taskSwap.findUnique({
    where: { id: swapId },
    select: swapSelect,
  });
}

/**
 * Accept a swap inside a running transaction.
 *
 * Everything the proposal checked is re-checked here under row locks, because
 * any of it can change between proposal and acceptance:
 *   - the swap is still pending (a concurrent accept/reject loses),
 *   - both tasks are still pending,
 *   - each task is still assigned to the person the swap expects. Without this
 *     a second proposal for an already-swapped task would take it from its new
 *     owner.
 * Then it swaps the assignees (deadlines are kept: a swap trades turns, it
 * does not restart them), marks the swap accepted, and cancels every other
 * pending swap that involves either task.
 *
 * The caller MUST pass the Prisma transaction client.
 *
 * @throws ConflictError when the swap can no longer be applied.
 */
export async function acceptSwapInTx(
  tx: Prisma.TransactionClient,
  swapId: string,
): Promise<SwapRecord> {
  await tx.$executeRaw`SELECT id FROM task_swaps WHERE id = ${swapId}::uuid FOR UPDATE`;

  const swap = await tx.taskSwap.findUnique({
    where: { id: swapId },
    select: {
      status: true,
      requesterId: true,
      receiverId: true,
      offeredTaskId: true,
      requestedTaskId: true,
    },
  });
  if (!swap) {
    throw ConflictError('Swap no longer exists');
  }
  if (swap.status !== 'pending') {
    throw ConflictError(`Swap has already been resolved (current status: '${swap.status}')`);
  }

  const taskIds = [swap.offeredTaskId, swap.requestedTaskId];

  // Lock in a fixed order so two swaps touching the same tasks cannot deadlock.
  await tx.$executeRaw`
    SELECT id FROM tasks
    WHERE id IN (${swap.offeredTaskId}::uuid, ${swap.requestedTaskId}::uuid)
    ORDER BY id
    FOR UPDATE
  `;

  const tasks = await tx.task.findMany({
    where: { id: { in: taskIds } },
    select: { id: true, status: true, assignedTo: true },
  });

  const offered = tasks.find((t) => t.id === swap.offeredTaskId);
  const requested = tasks.find((t) => t.id === swap.requestedTaskId);

  if (!offered || !requested) {
    throw ConflictError('One or both swap tasks no longer exist');
  }
  for (const task of [offered, requested]) {
    if (task.status !== 'pending') {
      throw ConflictError(`Task ${task.id} is no longer pending (status: ${task.status})`);
    }
  }
  if (offered.assignedTo !== swap.requesterId || requested.assignedTo !== swap.receiverId) {
    throw ConflictError(
      'These tasks have changed hands since the swap was proposed. Propose a new swap.',
    );
  }

  await tx.task.update({
    where: { id: swap.offeredTaskId },
    data: { assignedTo: swap.receiverId },
  });
  await tx.task.update({
    where: { id: swap.requestedTaskId },
    data: { assignedTo: swap.requesterId },
  });

  const accepted = await tx.taskSwap.update({
    where: { id: swapId },
    data: { status: 'accepted' },
    select: swapSelect,
  });

  // Other proposals for these tasks were made against the old owners.
  await tx.taskSwap.updateMany({
    where: {
      id: { not: swapId },
      status: 'pending',
      OR: [{ offeredTaskId: { in: taskIds } }, { requestedTaskId: { in: taskIds } }],
    },
    data: { status: 'canceled' },
  });

  return accepted;
}

/**
 * Move a pending swap to 'rejected' or 'canceled'.
 * Returns null when the swap was no longer pending (a concurrent accept won).
 */
export async function resolvePendingSwap(
  swapId: string,
  status: 'rejected' | 'canceled',
): Promise<SwapRecord | null> {
  const result = await prisma.taskSwap.updateMany({
    where: { id: swapId, status: 'pending' },
    data: { status },
  });
  if (result.count === 0) return null;
  return findSwapById(swapId);
}

/**
 * Cancel pending swaps that can no longer be accepted: either task has left
 * 'pending' or changed hands, or either party is no longer an active member.
 *
 * @param houseId - Limit to one house; omit to sweep every house.
 * @returns Number of swaps canceled.
 */
export async function cancelStaleSwaps(houseId?: string): Promise<number> {
  const houseFilter = houseId ? Prisma.sql`AND s.house_id = ${houseId}::uuid` : Prisma.empty;

  return prisma.$executeRaw`
    UPDATE task_swaps AS s
    SET status = 'canceled', updated_at = NOW()
    FROM tasks AS o, tasks AS r
    WHERE s.status = 'pending'
      ${houseFilter}
      AND o.id = s.offered_task_id
      AND r.id = s.requested_task_id
      AND (
        o.status <> 'pending'
        OR r.status <> 'pending'
        OR o.assigned_to <> s.requester_id
        OR r.assigned_to <> s.receiver_id
        OR NOT EXISTS (
          SELECT 1 FROM house_members m
          WHERE m.house_id = s.house_id AND m.user_id = s.requester_id AND m.status = 'active'
        )
        OR NOT EXISTS (
          SELECT 1 FROM house_members m
          WHERE m.house_id = s.house_id AND m.user_id = s.receiver_id AND m.status = 'active'
        )
      )
  `;
}

/**
 * List all swaps for a house (paginated).
 */
export async function getSwapsByHouse(
  houseId: string,
  limit: number,
  offset: number,
): Promise<{ swaps: SwapRecord[]; total: number }> {
  const [swaps, total] = await prisma.$transaction([
    prisma.taskSwap.findMany({
      where: { houseId },
      select: swapSelect,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.taskSwap.count({ where: { houseId } }),
  ]);
  return { swaps, total };
}
