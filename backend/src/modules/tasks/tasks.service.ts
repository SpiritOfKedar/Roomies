/**
 * =============================================================================
 * Tasks Service — Business Logic + Rotation Engine
 * =============================================================================
 * The core fairness engine of the application.
 *
 * Rotation engine (executeAssignmentInTx → pickRotationAssigneeInTx):
 *   Runs inside a Prisma interactive transaction that holds a row lock on the
 *   house (SELECT FOR UPDATE), so assignments within one house are serialized
 *   while different houses stay fully concurrent.
 *
 *   Choosing who gets a chore next:
 *     1. Candidates are the house's active members (on-leave/inactive skipped).
 *     2. Whoever just completed the chore is left out. In a two-member house
 *        the chore simply switches to the other member.
 *     3. Members already at TASK_MAX_OPEN_PER_USER open tasks are skipped —
 *        unless that leaves nobody, in which case the cap is relaxed rather
 *        than failing the rotation.
 *     4. Lowest score wins. History is keyed on the chore, not its title:
 *            open workload (points-weighted) × 10
 *          + open turns of this chore         × 15
 *          + completed turns, last 90 days    × 5
 *          − days since last *completed* it   × 2   (capped at 90; join date
 *                                                    if never completed)
 *        Lapsed or rejected turns earn no credit, so letting a chore expire
 *        brings it straight back to you.
 *     5. Ties go to whoever was handed this chore least recently, then to
 *        join order.
 * =============================================================================
 */

import { prisma } from '../../shared/db/prisma';

import { AppError, NotFoundError, ForbiddenError } from '../../shared/utils/app-error';
import * as tasksRepo from './tasks.repository';
import * as choresRepo from './chores.repository';
import * as submissionsRepo from './task-submissions.repository';
import * as swapRepo from './swap.repository';
import * as houseService from '../house/house.service';
import { logger } from '../../shared/utils/logger';
import { env } from '../../shared/utils/env';
import type { UpdateTaskInput } from './tasks.schema';
import {
  computeNextRotationDeadline,
  computeReassignmentDeadline,
  isNextCycleDue,
  windowMinutesFor,
} from './tasks.rotation';
import * as houseRepo from '../house/house.repository';
import * as commentsRepo from './task-comments.repository';
import { logTaskActivity } from './task-activity.service';
import { buildTaskFeed } from './task-feed.service';
import { buildChoreThread } from './chore-thread.service';
import { maxSubmissionAttempts } from './task-limits';
import {
  cached,
  houseTasksKey,
  invalidateHouseCache,
} from '../../shared/cache/redis-cache';

type TxClient = Parameters<typeof tasksRepo.lockHouseForUpdate>[0];

/** A chore turn still in play: it blocks a new turn of the same chore. */
const OPEN_STATUSES = ['pending', 'submitted', 'disputed'];

export interface RotationAssignOptions {
  /** The member who just completed the chore; left out of the immediate re-assign. */
  excludeUserId?: string;
  choreId?: string;
  spawnedFromTaskId?: string;
  rewardPoints?: number;
  penaltyFine?: number;
}

// ---- Service Functions ----

/**
 * ============================================================================
 * ROTATION ENGINE — Create a task and assign it fairly.
 * ============================================================================
 *
 * @param requestingUserId - The user triggering the assignment (must be a house member)
 * @param houseId - The house UUID
 * @param title - The task title
 * @param deadlineStr - ISO 8601 deadline string
 * @returns The created task with assignee details
 *
 * @throws ForbiddenError - If the requesting user is not an active house member
 * @throws AppError(400) - If the house has no active members
 * @throws NotFoundError - If the house doesn't exist
 */
export async function assignNextTask(
  requestingUserId: string,
  houseId: string,
  title: string,
  deadlineStr: string,
  explicitAssignedTo?: string,
  explicitWeight?: number,
  isRecurring?: boolean,
  cronSchedule?: string,
  rotationOptions?: RotationAssignOptions,
) {
  await houseService.verifyMembership(houseId, requestingUserId);

  const deadline = new Date(deadlineStr);
  if (deadline <= new Date()) {
    throw new AppError('Deadline must be in the future', 400);
  }

  if (explicitAssignedTo && explicitAssignedTo !== requestingUserId) {
    await houseService.verifyAdminRole(houseId, requestingUserId);
  }

  const rewardPoints =
    rotationOptions?.rewardPoints ??
    (explicitWeight ? explicitWeight * 10 : undefined);
  const penaltyFine =
    rotationOptions?.penaltyFine ??
    (explicitWeight ? explicitWeight * 5 : undefined);

  const task = await prisma.$transaction(async (tx) => {
    return executeAssignmentInTx(tx, {
      houseId,
      title,
      deadline,
      explicitAssignedTo,
      rewardPoints,
      penaltyFine,
      isRecurring,
      cronSchedule,
      rotationOptions,
    });
  });

  await invalidateHouseCache(houseId);

  return task;
}

interface AssignmentParams {
  houseId: string;
  title: string;
  deadline: Date;
  explicitAssignedTo?: string;
  rewardPoints?: number;
  penaltyFine?: number;
  isRecurring?: boolean;
  cronSchedule?: string;
  rotationOptions?: RotationAssignOptions;
}

async function executeAssignmentInTx(tx: TxClient, params: AssignmentParams) {
  const {
    houseId,
    title,
    deadline,
    explicitAssignedTo,
    rewardPoints,
    penaltyFine,
    isRecurring,
    cronSchedule,
    rotationOptions,
  } = params;

  const lockedRows = await tasksRepo.lockHouseForUpdate(tx, houseId);
  if (lockedRows.length === 0) {
    throw NotFoundError('House');
  }

  const activeMembers = await tasksRepo.getActiveMembersInTx(tx, houseId);
  if (activeMembers.length === 0) {
    throw new AppError('Cannot assign task: no active members in house', 400);
  }

  // Resolve the chore first: rotation history is keyed on it.
  const { choreId, cycleNumber } = await resolveChoreInTx(tx, {
    houseId,
    title,
    deadline,
    rewardPoints,
    penaltyFine,
    isRecurring,
    cronSchedule,
    choreId: rotationOptions?.choreId,
  });

  let assignee: { userId: string; name: string };

  if (explicitAssignedTo) {
    const member = activeMembers.find((m) => m.userId === explicitAssignedTo);
    if (!member) {
      throw new AppError('Cannot assign task: designated user is not an active member', 400);
    }
    assignee = { userId: member.userId, name: member.user.name };
    logger.info(
      { houseId, choreId, assignedTo: assignee.userId, mode: 'explicit' },
      'Rotation engine: explicit assignment',
    );
  } else {
    assignee = await pickRotationAssigneeInTx(tx, {
      houseId,
      choreId,
      choreTitle: title,
      activeMembers,
      excludeUserId: rotationOptions?.excludeUserId,
    });
  }

  const createdTask = await tasksRepo.createTaskInTx(tx, {
    houseId,
    choreId,
    cycleNumber,
    assignedTo: assignee.userId,
    title,
    deadline,
    rewardPoints,
    penaltyFine,
    isRecurring,
    cronSchedule,
    spawnedFromTaskId: rotationOptions?.spawnedFromTaskId,
  });

  await logTaskActivity(
    createdTask.id,
    rotationOptions?.spawnedFromTaskId ? 'rotated' : 'assigned',
    explicitAssignedTo ? undefined : null,
    {
      title,
      assignedTo: assignee.userId,
      assigneeName: assignee.name,
      deadline: deadline.toISOString(),
      spawnedFromTaskId: rotationOptions?.spawnedFromTaskId ?? null,
    },
    tx,
  );

  return createdTask;
}

/**
 * Find (or create) the chore a new turn belongs to and its next cycle number.
 * Runs under the house lock, so the one-open-turn-per-chore rule holds even
 * when a manual assignment races an automatic rotation.
 */
async function resolveChoreInTx(
  tx: TxClient,
  data: {
    houseId: string;
    title: string;
    deadline: Date;
    rewardPoints?: number;
    penaltyFine?: number;
    isRecurring?: boolean;
    cronSchedule?: string;
    choreId?: string;
  },
): Promise<{ choreId: string; cycleNumber: number }> {
  const existing = data.choreId
    ? await tx.chore.findUnique({ where: { id: data.choreId } })
    : await tx.chore.findUnique({
        where: { houseId_title: { houseId: data.houseId, title: data.title } },
      });

  if (!existing) {
    if (data.choreId) throw NotFoundError('Chore');
    const chore = await choresRepo.createChoreInTx(tx, {
      houseId: data.houseId,
      title: data.title,
      isRecurring: data.isRecurring,
      cronSchedule: data.cronSchedule,
      rewardPoints: data.rewardPoints,
      penaltyFine: data.penaltyFine,
      deadlineWindowMinutes: windowMinutesFor(data.deadline),
    });
    return { choreId: chore.id, cycleNumber: 1 };
  }

  const openCount = await tx.task.count({
    where: { choreId: existing.id, status: { in: OPEN_STATUSES } },
  });
  if (openCount > 0) {
    throw new AppError(
      `An open instance of "${existing.title}" already exists. Complete or resolve it first.`,
      400,
    );
  }

  if (existing.deadlineWindowMinutes == null) {
    await tx.chore.update({
      where: { id: existing.id },
      data: { deadlineWindowMinutes: windowMinutesFor(data.deadline) },
    });
  }

  return {
    choreId: existing.id,
    cycleNumber: await choresRepo.getNextCycleNumber(tx, existing.id),
  };
}

interface PickAssigneeParams {
  houseId: string;
  choreId: string;
  choreTitle: string;
  activeMembers: tasksRepo.ActiveMemberRow[];
  excludeUserId?: string;
}

/**
 * Choose the member who should take the next turn of a chore. Never fails
 * while the house has at least one candidate; see the header for the rules.
 */
async function pickRotationAssigneeInTx(
  tx: TxClient,
  params: PickAssigneeParams,
): Promise<{ userId: string; name: string }> {
  const { houseId, choreId, choreTitle, activeMembers } = params;

  // Only exclude someone who is still in the rotation. An exclusion that
  // matches nobody would otherwise make the two-member rule below always pick
  // the earliest joiner.
  const excludeUserId =
    params.excludeUserId && activeMembers.some((m) => m.userId === params.excludeUserId)
      ? params.excludeUserId
      : undefined;

  if (activeMembers.length === 2 && excludeUserId) {
    const other = activeMembers.find((m) => m.userId !== excludeUserId)!;
    logger.info(
      {
        event: 'rotation_decision',
        houseId,
        choreId,
        choreTitle,
        excludeUserId,
        mode: 'two_member_switch',
        selected: { userId: other.userId, name: other.user.name },
      },
      'Rotation engine: 2-member switch to the member who did not just do it',
    );
    return { userId: other.userId, name: other.user.name };
  }

  const stats = await tasksRepo.getChoreRotationStats(tx, houseId, choreId, activeMembers);
  const maxOpen = env.TASK_MAX_OPEN_PER_USER;

  const candidates = stats.map((s) => {
    const score =
      s.openLoad * 10 +
      s.openTasksSameChore * 15 +
      s.completedCountSameChore * 5 -
      s.daysSinceLastCompletionSameChore * 2;
    return {
      ...s,
      score: Math.round(score * 100) / 100,
      isCompleter: s.userId === excludeUserId,
      atCap: s.openTasks >= maxOpen,
    };
  });

  // Prefer members under the cap who did not just do it. Relax the cap, then
  // the exclusion, rather than leaving the chore with nobody.
  let pool = candidates.filter((c) => !c.isCompleter && !c.atCap);
  let relaxed: string | null = null;
  if (pool.length === 0) {
    pool = candidates.filter((c) => !c.isCompleter);
    relaxed = 'open_task_cap';
  }
  if (pool.length === 0) {
    pool = candidates;
    relaxed = 'completer_exclusion';
  }

  pool.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    const aLast = a.lastAssignedSameChore?.getTime() ?? -Infinity;
    const bLast = b.lastAssignedSameChore?.getTime() ?? -Infinity;
    if (aLast !== bLast) return aLast < bLast ? -1 : 1;
    return a.index - b.index;
  });

  const selected = pool[0];

  logger.info(
    {
      event: 'rotation_decision',
      houseId,
      choreId,
      choreTitle,
      excludeUserId,
      maxOpenPerUser: maxOpen,
      relaxed,
      candidates: candidates.map((c) => ({
        userId: c.userId,
        name: c.name,
        score: c.score,
        openTasks: c.openTasks,
        openLoad: Math.round(c.openLoad * 10) / 10,
        openTasksSameChore: c.openTasksSameChore,
        completedCountSameChore: c.completedCountSameChore,
        daysSinceLastCompletionSameChore: Math.round(c.daysSinceLastCompletionSameChore * 10) / 10,
        isCompleter: c.isCompleter,
        atCap: c.atCap,
      })),
      selected: { userId: selected.userId, name: selected.name, score: selected.score },
    },
    'Rotation engine: per-chore fair assignment',
  );

  return { userId: selected.userId, name: selected.name };
}

export interface RotationResult {
  rotated: boolean;
  skipped?: boolean;
  reason?: string;
  newTaskId?: string;
  assignedTo?: string;
  assigneeName?: string;
}

/** Instance states after which a recurring chore moves on to its next cycle. */
const ROTATABLE_STATUSES = ['completed', 'expired', 'rejected'];

/**
 * After a chore instance reaches a terminal state (completed, expired or
 * rejected), spawn the next pending instance for the same recurring chore.
 *
 * - completed: the completer is excluded from the immediate re-assign.
 * - expired / rejected: nobody is excluded and the turn earns no credit, so
 *   the fairness score hands it straight back to the member who let it lapse.
 * - scheduled chores (cron): the next turn waits until the current schedule
 *   period ends. Until then this returns `waiting_for_schedule` without
 *   marking the instance handled, and the hourly recurring worker spawns it.
 */
export async function completeAndRotateTask(completedTaskId: string): Promise<RotationResult> {
  const completed = await prisma.task.findUnique({
    where: { id: completedTaskId },
    select: {
      id: true,
      houseId: true,
      choreId: true,
      cycleNumber: true,
      assignedTo: true,
      title: true,
      status: true,
      rotationSpawnedAt: true,
      createdAt: true,
      rewardPoints: true,
      penaltyFine: true,
      isRecurring: true,
      cronSchedule: true,
      chore: {
        select: {
          title: true,
          isRecurring: true,
          cronSchedule: true,
          rewardPoints: true,
          penaltyFine: true,
          deadlineWindowMinutes: true,
        },
      },
    },
  });

  if (!completed) {
    return { rotated: false, reason: 'task_not_found' };
  }
  if (!ROTATABLE_STATUSES.includes(completed.status)) {
    return { rotated: false, reason: 'not_terminal', skipped: true };
  }
  if (completed.rotationSpawnedAt) {
    return { rotated: false, reason: 'already_rotated', skipped: true };
  }

  const markHandled = () =>
    prisma.task.update({
      where: { id: completedTaskId },
      data: { rotationSpawnedAt: new Date() },
    });

  const isRecurring = completed.chore?.isRecurring ?? completed.isRecurring;
  if (!isRecurring) {
    await markHandled();
    await invalidateHouseCache(completed.houseId);
    return { rotated: false, reason: 'not_recurring', skipped: true };
  }

  const activeCount = await prisma.houseMember.count({
    where: { houseId: completed.houseId, status: 'active' },
  });
  if (activeCount <= 1) {
    logger.debug({ completedTaskId }, 'completeAndRotateTask: solo house, skip rotation');
    await markHandled();
    await invalidateHouseCache(completed.houseId);
    return { rotated: false, reason: 'solo_house', skipped: true };
  }

  const cronSchedule = completed.chore?.cronSchedule ?? completed.cronSchedule ?? undefined;
  const now = new Date();

  if (!isNextCycleDue(cronSchedule, completed.createdAt, now)) {
    return { rotated: false, reason: 'waiting_for_schedule', skipped: true };
  }

  const newDeadline = computeNextRotationDeadline(
    cronSchedule,
    completed.chore?.deadlineWindowMinutes,
    completed.createdAt,
    now,
  );

  const choreTitle = completed.chore?.title ?? completed.title;
  const choreReward = completed.chore?.rewardPoints ?? completed.rewardPoints;
  const chorePenalty = Number(completed.chore?.penaltyFine ?? completed.penaltyFine);

  const outcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ rotation_spawned_at: Date | null }[]>`
      SELECT rotation_spawned_at FROM tasks WHERE id = ${completedTaskId}::uuid FOR UPDATE
    `;
    if (locked[0]?.rotation_spawned_at) {
      return { kind: 'already_rotated' as const };
    }

    // Re-check under the house lock so a manual assignment cannot slip in
    // between these checks and the new turn being created.
    await tasksRepo.lockHouseForUpdate(tx, completed.houseId);
    const markHandledInTx = () =>
      tx.task.update({
        where: { id: completedTaskId },
        data: { rotationSpawnedAt: new Date() },
      });

    // A later cycle already exists (e.g. an admin re-created the chore by hand):
    // this instance has been superseded and must not spawn another one.
    const newerCycle = await tx.task.count({
      where: { choreId: completed.choreId, cycleNumber: { gt: completed.cycleNumber } },
    });
    if (newerCycle > 0) {
      await markHandledInTx();
      return { kind: 'superseded' as const };
    }

    const openDuplicate = await tx.task.count({
      where: {
        choreId: completed.choreId,
        id: { not: completedTaskId },
        status: { in: OPEN_STATUSES },
      },
    });
    if (openDuplicate > 0) {
      await markHandledInTx();
      return { kind: 'open_instance_exists' as const };
    }

    const created = await executeAssignmentInTx(tx, {
      houseId: completed.houseId,
      title: choreTitle,
      deadline: newDeadline,
      rewardPoints: choreReward,
      penaltyFine: chorePenalty,
      isRecurring,
      cronSchedule,
      rotationOptions: {
        excludeUserId: completed.status === 'completed' ? completed.assignedTo : undefined,
        choreId: completed.choreId,
        spawnedFromTaskId: completedTaskId,
      },
    });

    await markHandledInTx();

    return { kind: 'rotated' as const, task: created };
  });

  if (outcome.kind !== 'rotated') {
    await invalidateHouseCache(completed.houseId);
    return { rotated: false, reason: outcome.kind, skipped: true };
  }

  const newTask = outcome.task;

  logger.info(
    {
      completedTaskId,
      newTaskId: newTask.id,
      assignedTo: newTask.assignedTo,
      assigneeName: newTask.assignee.name,
      title: choreTitle,
      newDeadline,
    },
    'Chore rotation: spawned next instance',
  );

  await invalidateHouseCache(completed.houseId);

  return {
    rotated: true,
    newTaskId: newTask.id,
    assignedTo: newTask.assignedTo,
    assigneeName: newTask.assignee.name,
  };
}

/** @deprecated Use completeAndRotateTask */
export async function spawnNextChoreInstance(completedTaskId: string) {
  const result = await completeAndRotateTask(completedTaskId);
  if (!result.rotated || !result.newTaskId) return null;
  return prisma.task.findUnique({
    where: { id: result.newTaskId },
    include: { assignee: { select: { id: true, name: true, email: true } } },
  });
}

/** Open turns that move to someone else when their assignee leaves or goes on leave. */
const HANDOFF_STATUSES = ['pending', 'disputed'];

export interface MemberHandoffResult {
  reassigned: number;
  expired: number;
  kept: number;
}

/**
 * Hand a member's open turns to other members after they go on leave or leave
 * the house, so they are not penalised for chores they can no longer do and
 * the chores are not stuck until they expire.
 *
 * - pending / disputed turns are reassigned through the rotation engine and
 *   restart as pending for the new assignee, with a fresh attempt count.
 * - submitted turns stay put: the work is done and the vote decides.
 * - With nobody left to take a turn, a departing member's turns are closed
 *   without penalty; a member on leave keeps theirs.
 */
export async function handOffOpenTasksForMember(
  houseId: string,
  userId: string,
  reason: 'on_leave' | 'inactive',
): Promise<MemberHandoffResult> {
  const open = await prisma.task.findMany({
    where: { houseId, assignedTo: userId, status: { in: HANDOFF_STATUSES } },
    select: { id: true },
  });

  const result: MemberHandoffResult = { reassigned: 0, expired: 0, kept: 0 };

  for (const { id } of open) {
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;
        await tasksRepo.lockHouseForUpdate(tx, houseId);

        const task = await tx.task.findUnique({
          where: { id },
          select: {
            id: true,
            choreId: true,
            title: true,
            status: true,
            assignedTo: true,
            deadline: true,
            cronSchedule: true,
            chore: { select: { cronSchedule: true, deadlineWindowMinutes: true } },
          },
        });
        if (!task || task.assignedTo !== userId || !HANDOFF_STATUSES.includes(task.status)) {
          return 'skipped' as const;
        }

        const others = (await tasksRepo.getActiveMembersInTx(tx, houseId)).filter(
          (m) => m.userId !== userId,
        );

        if (others.length === 0) {
          if (reason === 'on_leave') return 'kept' as const;
          await tx.task.update({
            where: { id },
            data: { status: 'expired', currentSubmissionId: null },
          });
          return 'expired' as const;
        }

        const next = await pickRotationAssigneeInTx(tx, {
          houseId,
          choreId: task.choreId,
          choreTitle: task.title,
          activeMembers: others,
        });
        const deadline = computeReassignmentDeadline(
          task.deadline,
          task.chore?.cronSchedule ?? task.cronSchedule,
          task.chore?.deadlineWindowMinutes,
        );

        await tx.task.update({
          where: { id },
          data: {
            assignedTo: next.userId,
            status: 'pending',
            currentSubmissionId: null,
            resubmissionCount: 0,
            deadline,
          },
        });

        await logTaskActivity(
          id,
          'reassigned',
          null,
          {
            reason,
            previousAssignedTo: userId,
            newAssignedTo: next.userId,
            assigneeName: next.name,
            previousStatus: task.status,
            newDeadline: deadline.toISOString(),
          },
          tx,
        );

        return 'reassigned' as const;
      });

      if (outcome === 'reassigned') result.reassigned++;
      else if (outcome === 'expired') result.expired++;
      else if (outcome === 'kept') result.kept++;
    } catch (err) {
      logger.error(
        { err, taskId: id, houseId, userId },
        'Failed to hand off task of departing member',
      );
    }
  }

  await swapRepo.cancelStaleSwaps(houseId);
  await invalidateHouseCache(houseId);

  logger.info({ houseId, userId, reason, ...result }, 'Handed off open tasks of member');

  return result;
}

/**
 * Submit proof for a task (change status to 'submitted').
 *
 * Guards:
 *   - Task must exist.
 *   - Only the assigned user can submit.
 *   - Task must be in 'pending' status.
 *   - Task must not be past its deadline.
 *
 * @param userId - The submitting user's UUID
 * @param taskId - The task UUID
 * @param imageUrl - Optional proof image URL
 * @returns The updated task
 */
export async function submitTask(
  userId: string,
  taskId: string,
  imageUrl?: string,
  clarification?: string,
) {
  const task = await tasksRepo.findTaskById(taskId);
  if (!task) {
    throw NotFoundError('Task');
  }

  if (task.assignedTo !== userId) {
    throw ForbiddenError('Only the assigned user can submit this task');
  }

  const isResubmit = task.status === 'disputed';
  const allowedStatuses = ['pending', 'disputed'];

  if (!allowedStatuses.includes(task.status)) {
    throw new AppError(
      `Cannot submit task: current status is '${task.status}' (must be pending or disputed)`,
      400,
    );
  }

  if (new Date(task.deadline) < new Date()) {
    throw new AppError('Cannot submit task: deadline has passed', 400);
  }

  const activeMembersCount = await prisma.houseMember.count({
    where: { houseId: task.houseId, status: 'active' },
  });

  const isSoloHouse = activeMembersCount <= 1;
  // Attempt 1 is the original submission; TASK_MAX_RESUBMISSIONS more are allowed.
  // Attempts are counted per assignee: reassignment resets resubmissionCount,
  // so a new assignee does not inherit the previous one's used attempts.
  const maxAttempts = maxSubmissionAttempts();
  const attemptsUsed = isResubmit ? task.resubmissionCount + 1 : 0;

  // Submission numbers keep counting across assignees so history stays ordered.
  const latestSubmission = await submissionsRepo.getLatestSubmission(taskId);
  const nextAttemptNumber = (latestSubmission?.attemptNumber ?? 0) + 1;

  if (attemptsUsed + 1 > maxAttempts) {
    throw new AppError(
      `Maximum resubmissions (${env.TASK_MAX_RESUBMISSIONS}) reached for this task`,
      400,
    );
  }

  if (isResubmit && !clarification?.trim()) {
    throw new AppError('Clarification is required when resubmitting after a dispute', 400);
  }

  const newStatus = isSoloHouse ? 'completed' : 'submitted';

  const committed = await prisma.$transaction(async (tx) => {
    const statusCondition = isResubmit ? ['disputed'] : ['pending'];
    const resolvedImageUrl = imageUrl ?? task.imageUrl ?? null;

    const updateResult = await tx.task.updateMany({
      where: { id: taskId, status: { in: statusCondition } },
      data: {
        status: newStatus,
        imageUrl: resolvedImageUrl,
        ...(isResubmit && { resubmissionCount: { increment: 1 } }),
      },
    });

    if (updateResult.count === 0) {
      return false;
    }

    const submission = await tx.taskSubmission.create({
      data: {
        taskId,
        attemptNumber: nextAttemptNumber,
        imageUrl: resolvedImageUrl,
        clarification: clarification?.trim() || null,
      },
    });

    await tx.task.update({
      where: { id: taskId },
      data: {
        currentSubmissionId: isSoloHouse ? null : submission.id,
      },
    });

    return true;
  });

  if (!committed) {
    throw new AppError('Task state was modified concurrently. Please try again.', 409);
  }

  // Fetch after the transaction closes so we read committed data with global prisma
  const updatedTask = await tasksRepo.findTaskById(taskId);
  if (!updatedTask) {
    throw new AppError('Task not found after submission update', 404);
  }

  logger.info(
    {
      taskId,
      userId,
      attemptNumber: nextAttemptNumber,
      isResubmit,
      newStatus,
    },
    `Task submitted (Solo House: ${isSoloHouse})`,
  );

  await logTaskActivity(taskId, 'submitted', userId, {
    attemptNumber: nextAttemptNumber,
    imageUrl: imageUrl ?? null,
    clarification: clarification?.trim() || null,
    isResubmit,
  });

  if (isSoloHouse) {
    await completeAndRotateTask(taskId);
  }

  await invalidateHouseCache(task.houseId);

  return updatedTask;
}

/**
 * Get paginated tasks for a house.
 * Verifies the requesting user is a member.
 *
 * @param userId - The requesting user's UUID
 * @param houseId - The house UUID
 * @param limit - Page size
 * @param offset - Number of records to skip
 * @returns Paginated task list with total count
 */
export async function getTasksByHouse(
  userId: string,
  houseId: string,
  limit: number,
  offset: number,
  statusFilter: 'active' | 'all' = 'active',
) {
  await houseService.verifyMembership(houseId, userId);

  const { tasks, total, completedCount } = await cached(
    `${houseTasksKey(houseId, statusFilter)}:${limit}:${offset}`,
    15,
    () => tasksRepo.getTasksByHouse(houseId, limit, offset, statusFilter),
  );

  return { tasks, total, limit, offset, completedCount };
}

/**
 * Get paginated chores for a house (one row per chore template).
 */
export async function getChoresByHouse(
  userId: string,
  houseId: string,
  limit: number,
  offset: number,
  statusFilter: 'active' | 'all' = 'active',
) {
  await houseService.verifyMembership(houseId, userId);

  const { chores, total, completedChoreCount } = await cached(
    `house:${houseId}:chores:${statusFilter}:${limit}:${offset}`,
    15,
    () => choresRepo.getChoresByHouse(houseId, limit, offset, statusFilter),
  );

  return { chores, total, limit, offset, completedChoreCount };
}

/**
 * Get a single task with submission and vote context.
 */
export async function getTaskById(userId: string, taskId: string) {
  const task = await tasksRepo.findTaskById(taskId);
  if (!task) throw NotFoundError('Task');

  await houseService.verifyMembership(task.houseId, userId);

  return {
    ...task,
    maxResubmissions: env.TASK_MAX_RESUBMISSIONS,
    maxAttempts: maxSubmissionAttempts(),
    // Submissions still allowed (the original counts as attempt 1)
    attemptsRemaining: Math.max(
      0,
      maxSubmissionAttempts() - (task.currentSubmission ? task.resubmissionCount + 1 : 0),
    ),
  };
}

/**
 * Get submission and voting history for a task.
 */
export async function getTaskHistory(userId: string, taskId: string) {
  const task = await tasksRepo.findTaskById(taskId);
  if (!task) throw NotFoundError('Task');

  await houseService.verifyMembership(task.houseId, userId);

  const submissions = await submissionsRepo.getSubmissionsWithVotes(taskId);

  const rounds = submissions.map((sub) => {
    const approved = sub.votes.filter((v) => v.vote === 'approve').length;
    const rejected = sub.votes.filter((v) => v.vote === 'reject').length;
    const isCurrent = sub.id === task.currentSubmissionId;

    let outcome: string | null = null;
    const majorityMet = approved >= rejected && approved > 0 && sub.votes.length > 0;

    if (!isCurrent) {
      if (approved > rejected) outcome = 'approved';
      else if (rejected > approved) outcome = 'disputed';
      else if (sub.votes.length > 0) outcome = 'tie';
    } else if (task.status === 'completed' || majorityMet) {
      outcome = 'approved';
    } else if (task.status === 'disputed') {
      outcome = 'disputed';
    } else if (task.status === 'rejected') {
      outcome = 'rejected';
    } else if (task.status === 'submitted') {
      outcome = majorityMet ? 'approved' : 'voting';
    }

    return {
      submissionId: sub.id,
      attemptNumber: sub.attemptNumber,
      imageUrl: sub.imageUrl,
      clarification: sub.clarification,
      submittedAt: sub.createdAt,
      isCurrent,
      outcome,
      votes: sub.votes.map((v) => ({
        userId: v.userId,
        userName: v.user.name,
        vote: v.vote,
        reason: v.reason,
        createdAt: v.createdAt,
      })),
      tallies: { approved, rejected },
    };
  });

  return {
    taskId,
    title: task.title,
    status: task.status,
    resubmissionCount: task.resubmissionCount,
    maxResubmissions: env.TASK_MAX_RESUBMISSIONS,
    rounds,
  };
}

/** Statuses admins may edit (terminal states stay immutable). */
const ADMIN_EDITABLE_STATUSES = ['pending', 'submitted', 'disputed'] as const;

/**
 * Admin mutation of an active task.
 *
 * Guards:
 *   - Requesting user must be an active house admin.
 *   - Task must exist and belong to the given house.
 *   - Task must be pending, submitted, or disputed (completed/rejected/expired are immutable).
 *   - If deadline is being updated, it must be in the future.
 *   - Reassignment updates the existing task in place — never creates a new record.
 *
 * @param requestingUserId - The admin user's UUID
 * @param houseId          - The house UUID (ownership scope)
 * @param taskId           - The task UUID to update
 * @param data             - Partial update object
 * @returns The updated task record
 */
export async function updateTask(
  requestingUserId: string,
  houseId: string,
  taskId: string,
  data: UpdateTaskInput,
) {
  await houseService.verifyAdminRole(houseId, requestingUserId);

  const task = await tasksRepo.findTaskById(taskId);
  if (!task || task.houseId !== houseId) {
    throw NotFoundError('Task');
  }

  if (!ADMIN_EDITABLE_STATUSES.includes(task.status as (typeof ADMIN_EDITABLE_STATUSES)[number])) {
    throw new AppError(
      `Cannot modify task in state '${task.status}'. Only pending, submitted, or disputed tasks can be edited.`,
      400,
    );
  }

  if (data.assignedTo !== undefined) {
    const isMember = await houseRepo.isActiveMember(houseId, data.assignedTo);
    if (!isMember) {
      throw new AppError('assignedTo must be an active house member', 400);
    }
  }

  const isReassignment =
    data.assignedTo !== undefined && data.assignedTo !== task.assignedTo;
  const isRename = data.title !== undefined && data.title !== task.title;

  const chore = await prisma.chore.findUnique({
    where: { id: task.choreId },
    select: { id: true, title: true, cronSchedule: true, deadlineWindowMinutes: true },
  });

  let deadline: Date | undefined;
  if (data.deadline) {
    deadline = new Date(data.deadline);
    if (deadline <= new Date()) {
      throw new AppError('New deadline must be in the future', 400);
    }
  } else if (isReassignment) {
    deadline = computeReassignmentDeadline(
      task.deadline,
      chore?.cronSchedule ?? task.cronSchedule,
      chore?.deadlineWindowMinutes,
    );
  }

  // Renaming a turn renames its chore, so future turns keep the new name and
  // the chore stays the single owner of its rotation history.
  if (isRename && chore && chore.title !== data.title) {
    const clash = await prisma.chore.findUnique({
      where: { houseId_title: { houseId, title: data.title! } },
      select: { id: true },
    });
    if (clash && clash.id !== chore.id) {
      throw new AppError(`Another chore in this house is already called "${data.title}"`, 409);
    }
    await prisma.chore.update({ where: { id: chore.id }, data: { title: data.title } });
  }

  const updated = await tasksRepo.updateTaskFields(taskId, {
    ...(data.title !== undefined && { title: data.title }),
    ...(deadline !== undefined && { deadline }),
    ...(data.assignedTo !== undefined && { assignedTo: data.assignedTo }),
    ...(data.rewardPoints !== undefined && { rewardPoints: data.rewardPoints }),
    ...(data.penaltyFine !== undefined && { penaltyFine: data.penaltyFine }),
    // A new assignee starts the turn fresh: pending, with their own attempts.
    ...(isReassignment && {
      status: 'pending',
      currentSubmissionId: null,
      resubmissionCount: 0,
    }),
  });

  if (isReassignment) {
    await swapRepo.cancelStaleSwaps(houseId);
  }

  await logTaskActivity(
    taskId,
    isReassignment ? 'reassigned' : 'admin_edit',
    requestingUserId,
    {
      changes: data,
      previousAssignedTo: task.assignedTo,
      newAssignedTo: data.assignedTo ?? task.assignedTo,
      previousStatus: task.status,
      newDeadline: deadline?.toISOString() ?? task.deadline.toISOString(),
    },
  );

  logger.info({ taskId, houseId, requestingUserId, changes: data, isReassignment }, 'Admin updated task');

  await invalidateHouseCache(houseId);

  return updated;
}

/**
 * Admin delete of an active task (pending, submitted, or disputed).
 */
export async function deleteTask(
  requestingUserId: string,
  houseId: string,
  taskId: string,
) {
  await houseService.verifyAdminRole(houseId, requestingUserId);

  const task = await tasksRepo.findTaskById(taskId);
  if (!task || task.houseId !== houseId) {
    throw NotFoundError('Task');
  }

  if (!ADMIN_EDITABLE_STATUSES.includes(task.status as (typeof ADMIN_EDITABLE_STATUSES)[number])) {
    throw new AppError(
      `Cannot delete task in state '${task.status}'. Only pending, submitted, or disputed tasks can be deleted.`,
      400,
    );
  }

  await prisma.task.delete({ where: { id: taskId } });

  logger.info({ taskId, houseId, requestingUserId, status: task.status }, 'Admin deleted task');

  await invalidateHouseCache(houseId);

  return { deleted: true, taskId };
}

/**
 * Unified chore feed (lineage + submissions + activity + comments).
 */
export async function getTaskFeed(userId: string, taskId: string) {
  const task = await tasksRepo.findTaskById(taskId);
  if (!task) throw NotFoundError('Task');

  await houseService.verifyMembership(task.houseId, userId);

  const feed = await buildTaskFeed(taskId);

  return {
    taskId,
    title: task.title,
    status: task.status,
    taskIds: feed.taskIds,
    items: feed.items,
    comments: feed.comments,
  };
}

/**
 * Full chore thread across all rotation cycles.
 */
export async function getChoreThread(userId: string, choreId: string) {
  const chore = await prisma.chore.findUnique({
    where: { id: choreId },
    select: { houseId: true },
  });
  if (!chore) throw NotFoundError('Chore');

  await houseService.verifyMembership(chore.houseId, userId);

  const thread = await buildChoreThread(choreId);
  if (!thread) throw NotFoundError('Chore');

  return thread;
}

/**
 * Resolve chore thread from a task instance id.
 */
export async function getChoreThreadForTask(userId: string, taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { choreId: true, houseId: true },
  });
  if (!task) throw NotFoundError('Task');

  await houseService.verifyMembership(task.houseId, userId);

  return getChoreThread(userId, task.choreId);
}

/**
 * Add a threaded comment on a chore submission.
 */
export async function createTaskComment(
  userId: string,
  taskId: string,
  body: string,
  parentId?: string,
  imageUrl?: string,
  submissionId?: string,
) {
  const task = await tasksRepo.findTaskById(taskId);
  if (!task) throw NotFoundError('Task');

  await houseService.verifyMembership(task.houseId, userId);

  const taskWithChore = await prisma.task.findUnique({
    where: { id: taskId },
    select: { choreId: true },
  });
  if (!taskWithChore) throw NotFoundError('Task');

  if (submissionId) {
    const submission = await prisma.taskSubmission.findFirst({
      where: { id: submissionId, taskId: { in: await choresRepo.getInstanceIdsForChore(taskWithChore.choreId) } },
    });
    if (!submission) {
      throw new AppError('Submission not found on this chore', 400);
    }
  }

  if (parentId) {
    const parent = await commentsRepo.findCommentById(parentId);
    if (!parent) {
      throw new AppError('Parent comment not found', 400);
    }
    if (submissionId && parent.submissionId !== submissionId) {
      throw new AppError('Parent comment must be on the same submission', 400);
    }
    if (!submissionId && parent.taskId !== taskId) {
      throw new AppError('Parent comment not found on this task', 400);
    }
  }

  return commentsRepo.createComment({
    taskId,
    choreId: taskWithChore.choreId,
    submissionId: submissionId ?? null,
    userId,
    body,
    parentId,
    imageUrl,
  });
}

/**
 * Delete own comment or any comment as admin.
 */
export async function deleteTaskComment(
  userId: string,
  taskId: string,
  commentId: string,
) {
  const comment = await commentsRepo.findCommentById(commentId);
  if (!comment || comment.taskId !== taskId) {
    throw NotFoundError('Comment');
  }

  await houseService.verifyMembership(comment.task.houseId, userId);

  const isAdmin = await houseRepo.isActiveAdmin(comment.task.houseId, userId);
  if (comment.userId !== userId && !isAdmin) {
    throw ForbiddenError('You can only delete your own comments');
  }

  await commentsRepo.deleteComment(commentId);

  return { deleted: true, commentId };
}
