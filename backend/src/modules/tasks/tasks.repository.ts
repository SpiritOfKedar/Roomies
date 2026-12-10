/**
 * =============================================================================
 * Tasks Repository — Database Access Layer
 * =============================================================================
 * Isolates all Prisma queries for the `tasks` table.
 *
 * CRITICAL: The rotation-related queries (lock house row, fetch active members,
 * per-chore stats, create task) accept a Prisma TransactionClient to ensure
 * they run inside the same serializable transaction.
 * =============================================================================
 */

import { prisma } from '../../shared/db/prisma';
import { PrismaClient } from '@prisma/client';

/**
 * Transaction client type — matches the client interface available
 * inside Prisma's interactive transactions.
 */
type TxClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

// ---- Types ----

export interface LockedHouseRow {
  id: string;
  current_index: number;
}

export interface ActiveMemberRow {
  id: string;
  userId: string;
  joinedAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

// ---- Rotation Transaction Queries ----
// These methods accept a `tx` client to run inside an interactive transaction.

/**
 * Lock the house row using SELECT FOR UPDATE.
 * This prevents concurrent task assignments from reading stale `current_index`.
 *
 * MUST be called inside a Prisma interactive transaction.
 *
 * @param tx - The Prisma transaction client
 * @param houseId - The house UUID to lock
 * @returns The locked house row with current_index
 */
export async function lockHouseForUpdate(tx: TxClient, houseId: string): Promise<LockedHouseRow[]> {
  return tx.$queryRaw<LockedHouseRow[]>`
    SELECT id, current_index
    FROM houses
    WHERE id = ${houseId}::uuid
    FOR UPDATE
  `;
}

/**
 * Fetch all active members of a house ordered by joined_at ASC.
 * Called inside the rotation transaction to get the deterministic member list.
 *
 * @param tx - The Prisma transaction client
 * @param houseId - The house UUID
 * @returns Ordered list of active members
 */
export async function getActiveMembersInTx(
  tx: TxClient,
  houseId: string,
): Promise<ActiveMemberRow[]> {
  return tx.houseMember.findMany({
    where: {
      houseId,
      status: 'active',
    },
    orderBy: { joinedAt: 'asc' },
    select: {
      id: true,
      userId: true,
      joinedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
}

/**
 * Create a task record inside the rotation transaction.
 *
 * @param tx - The Prisma transaction client
 * @param data - Task creation data
 * @returns The created task with assignee details
 */
export async function createTaskInTx(
  tx: TxClient,
  data: {
    houseId: string;
    choreId: string;
    cycleNumber: number;
    assignedTo: string;
    title: string;
    deadline: Date;
    rewardPoints?: number;
    penaltyFine?: number;
    isRecurring?: boolean;
    cronSchedule?: string;
    spawnedFromTaskId?: string;
  },
) {
  return tx.task.create({
    data: {
      houseId: data.houseId,
      choreId: data.choreId,
      cycleNumber: data.cycleNumber,
      assignedTo: data.assignedTo,
      title: data.title,
      status: 'pending',
      deadline: data.deadline,
      ...(data.rewardPoints !== undefined && { rewardPoints: data.rewardPoints }),
      ...(data.penaltyFine !== undefined && { penaltyFine: data.penaltyFine }),
      ...(data.isRecurring !== undefined && { isRecurring: data.isRecurring }),
      ...(data.cronSchedule !== undefined && { cronSchedule: data.cronSchedule }),
      ...(data.spawnedFromTaskId !== undefined && { spawnedFromTaskId: data.spawnedFromTaskId }),
    },
    select: {
      id: true,
      houseId: true,
      choreId: true,
      cycleNumber: true,
      assignedTo: true,
      title: true,
      status: true,
      deadline: true,
      rewardPoints: true,
      penaltyFine: true,
      createdAt: true,
      assignee: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
}

// ---- Standard Queries (outside transactions) ----

/**
 * Find a task by its UUID.
 *
 * @param taskId - The task UUID
 * @returns Task with assignee and house info, or null
 */
export async function findTaskById(taskId: string) {
  return prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      houseId: true,
      choreId: true,
      cycleNumber: true,
      assignedTo: true,
      title: true,
      status: true,
      deadline: true,
      createdAt: true,
      imageUrl: true,
      rewardPoints: true,
      penaltyFine: true,
      isRecurring: true,
      cronSchedule: true,
      resubmissionCount: true,
      currentSubmissionId: true,
      assignee: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      currentSubmission: {
        select: {
          id: true,
          attemptNumber: true,
          imageUrl: true,
          clarification: true,
          createdAt: true,
        },
      },
    },
  });
}

/**
 * Update a task's status atomically.
 * Ensures the status has not changed concurrently.
 *
 * @param taskId - The task UUID
 * @param newStatus - New status value
 * @param expectedStatus - The status value that must currently be present
 * @param imageUrl - Optional image URL (for proof submission)
 * @returns Updated task record, or null if the conditional update fails
 */
export async function updateTaskStatusAtomic(
  taskId: string,
  newStatus: string,
  expectedStatus: string | string[],
  imageUrl?: string,
) {
  const statusCondition = Array.isArray(expectedStatus)
    ? { in: expectedStatus }
    : expectedStatus;

  const result = await prisma.task.updateMany({
    where: { id: taskId, status: statusCondition },
    data: {
      status: newStatus,
      ...(imageUrl && { imageUrl }),
    },
  });

  if (result.count === 0) return null;

  return findTaskById(taskId);
}

export interface ChoreRotationStat {
  userId: string;
  name: string;
  joinedAt: Date;
  /** Position in the joined-at order; final tiebreaker only. */
  index: number;
  /** Open tasks across all chores (count) — used for the per-user cap. */
  openTasks: number;
  /** Open tasks weighted by reward points (10 points = 1), each counting at least 1 overall. */
  openLoad: number;
  openTasksSameChore: number;
  /** Turns of this chore the member actually completed inside the fairness window. */
  completedCountSameChore: number;
  /**
   * Days since the member last *completed* this chore, or since they joined if
   * they never have; capped at the fairness window. Lapsed or rejected turns
   * do not count, so letting a chore expire does not pass it on for free.
   */
  daysSinceLastCompletionSameChore: number;
  /** When the member was last handed this chore at all; tiebreaker. */
  lastAssignedSameChore: Date | null;
}

/** History older than this does not affect who gets a chore next. */
export const FAIRNESS_WINDOW_DAYS = 90;

/**
 * Per-chore rotation stats for fair assignment, keyed on the chore (not its
 * title, which admins can rename).
 * Uses batched groupBy queries to avoid N+1 round trips inside interactive transactions
 * (Neon pooler will close long-running transactions).
 */
export async function getChoreRotationStats(
  tx: TxClient,
  houseId: string,
  choreId: string,
  members: ActiveMemberRow[],
): Promise<ChoreRotationStat[]> {
  const openStatuses = ['pending', 'submitted', 'disputed'];
  const dayMs = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const since = new Date(now - FAIRNESS_WINDOW_DAYS * dayMs);
  const memberIds = members.map((m) => m.userId);

  if (memberIds.length === 0) {
    return [];
  }

  const memberFilter = { houseId, assignedTo: { in: memberIds } };
  const choreFilter = { choreId, assignedTo: { in: memberIds } };

  const [openCounts, openSameChore, completedSameChore, lastCompletions, lastAssignments] =
    await Promise.all([
      tx.task.groupBy({
        by: ['assignedTo'],
        where: { ...memberFilter, status: { in: openStatuses } },
        _count: { id: true },
        _sum: { rewardPoints: true },
      }),
      tx.task.groupBy({
        by: ['assignedTo'],
        where: { ...choreFilter, status: { in: openStatuses } },
        _count: { id: true },
      }),
      tx.task.groupBy({
        by: ['assignedTo'],
        where: { ...choreFilter, status: 'completed', createdAt: { gte: since } },
        _count: { id: true },
      }),
      tx.task.groupBy({
        by: ['assignedTo'],
        where: { ...choreFilter, status: 'completed' },
        _max: { createdAt: true },
      }),
      tx.task.groupBy({
        by: ['assignedTo'],
        where: choreFilter,
        _max: { createdAt: true },
      }),
    ]);

  const openMap = new Map(
    openCounts.map((r) => [r.assignedTo, { count: r._count.id, points: r._sum.rewardPoints ?? 0 }]),
  );
  const openSameMap = new Map(openSameChore.map((r) => [r.assignedTo, r._count.id]));
  const completedMap = new Map(completedSameChore.map((r) => [r.assignedTo, r._count.id]));
  const lastCompletedMap = new Map(lastCompletions.map((r) => [r.assignedTo, r._max.createdAt]));
  const lastAssignedMap = new Map(lastAssignments.map((r) => [r.assignedTo, r._max.createdAt]));

  return members.map((member, index) => {
    const open = openMap.get(member.userId) ?? { count: 0, points: 0 };
    const lastCompleted = lastCompletedMap.get(member.userId) ?? null;
    const reference = lastCompleted ?? member.joinedAt;
    const daysSinceLastCompletionSameChore = Math.min(
      FAIRNESS_WINDOW_DAYS,
      Math.max(0, (now - reference.getTime()) / dayMs),
    );

    return {
      userId: member.userId,
      name: member.user.name,
      joinedAt: member.joinedAt,
      index,
      openTasks: open.count,
      openLoad: Math.max(open.count, open.points / 10),
      openTasksSameChore: openSameMap.get(member.userId) ?? 0,
      completedCountSameChore: completedMap.get(member.userId) ?? 0,
      daysSinceLastCompletionSameChore,
      lastAssignedSameChore: lastAssignedMap.get(member.userId) ?? null,
    };
  });
}

/**
 * Get paginated tasks for a house, newest first.
 *
 * @param houseId - The house UUID
 * @param limit - Number of tasks to return
 * @param offset - Number of tasks to skip
 * @returns Object with tasks array and total count
 */
const ACTIVE_STATUSES = ['pending', 'submitted', 'disputed'];
const DONE_STATUSES = ['completed', 'expired', 'rejected'];

export const TASK_LIST_SELECT = {
  id: true,
  houseId: true,
  choreId: true,
  cycleNumber: true,
  assignedTo: true,
  title: true,
  status: true,
  deadline: true,
  createdAt: true,
  imageUrl: true,
  rewardPoints: true,
  penaltyFine: true,
  isRecurring: true,
  cronSchedule: true,
  resubmissionCount: true,
  currentSubmissionId: true,
  assignee: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
  currentSubmission: {
    select: {
      id: true,
      attemptNumber: true,
      imageUrl: true,
      clarification: true,
      createdAt: true,
    },
  },
} as const;

export async function getTasksByHouse(
  houseId: string,
  limit: number,
  offset: number,
  statusFilter: 'active' | 'all' = 'active',
): Promise<{
  tasks: ReturnType<typeof findTaskById> extends Promise<infer T> ? NonNullable<T>[] : never;
  total: number;
  completedCount: number;
}> {
  const where =
    statusFilter === 'active'
      ? { houseId, status: { in: ACTIVE_STATUSES } }
      : { houseId };

  const [tasks, total, completedCount] = await Promise.all([
    prisma.task.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit,
      select: TASK_LIST_SELECT,
    }),
    prisma.task.count({ where }),
    statusFilter === 'active'
      ? prisma.task.count({ where: { houseId, status: { in: DONE_STATUSES } } })
      : Promise.resolve(0),
  ]);

  return { tasks, total, completedCount };
}
// ---- Admin Mutation ----

export interface UpdateTaskFieldsData {
  title?: string;
  deadline?: Date;
  assignedTo?: string;
  rewardPoints?: number;
  penaltyFine?: number;
  status?: string;
  currentSubmissionId?: string | null;
  resubmissionCount?: number;
}

/**
 * Update mutable fields of a task.
 * Only called after admin guards pass in the service.
 */
export async function updateTaskFields(taskId: string, data: UpdateTaskFieldsData) {
  await prisma.task.update({
    where: { id: taskId },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.deadline !== undefined && { deadline: data.deadline }),
      ...(data.assignedTo !== undefined && { assignedTo: data.assignedTo }),
      ...(data.rewardPoints !== undefined && { rewardPoints: data.rewardPoints }),
      ...(data.penaltyFine !== undefined && { penaltyFine: data.penaltyFine }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.currentSubmissionId !== undefined && { currentSubmissionId: data.currentSubmissionId }),
      ...(data.resubmissionCount !== undefined && { resubmissionCount: data.resubmissionCount }),
    },
  });

  return findTaskById(taskId);
}