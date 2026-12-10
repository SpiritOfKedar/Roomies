/**
 * Chore rotation helpers — deadline computation for spawned and reassigned instances.
 *
 * Two kinds of recurring chore:
 *   - Scheduled (cronSchedule set): one turn per schedule period. A turn finished
 *     early does not start the next one early; the next turn begins when the
 *     current period ends and is due at the end of the following period.
 *   - Unscheduled: the next turn starts when the previous one ends and lasts the
 *     chore's fixed window (Chore.deadlineWindowMinutes).
 *
 * Windows are never derived from a previous instance's deadline, so disputes,
 * swaps and admin edits on one turn cannot stretch every turn after it.
 */

import { CronExpressionParser } from 'cron-parser';
import { env } from '../../shared/utils/env';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const MIN_WINDOW_MS = HOUR_MS;
export const MAX_WINDOW_MS = 30 * DAY_MS;

/** Time a member is guaranteed after being handed a chore mid-turn (capped by the chore's window). */
export const REASSIGN_GRACE_MS = DAY_MS;

function clampWindowMs(ms: number): number {
  return Math.min(MAX_WINDOW_MS, Math.max(MIN_WINDOW_MS, ms));
}

function nextCronTick(cronSchedule: string, from: Date): Date {
  return CronExpressionParser.parse(cronSchedule, { currentDate: from }).next().toDate();
}

/** The window to store on a new chore, from the deadline its first turn was given. */
export function windowMinutesFor(deadline: Date, from: Date = new Date()): number {
  return Math.round(clampWindowMs(deadline.getTime() - from.getTime()) / MINUTE_MS);
}

/** How long one turn of a chore lasts. */
export function choreWindowMs(
  cronSchedule: string | null | undefined,
  windowMinutes: number | null | undefined,
  now: Date = new Date(),
): number {
  if (cronSchedule) {
    const first = nextCronTick(cronSchedule, now);
    const second = nextCronTick(cronSchedule, first);
    return clampWindowMs(second.getTime() - first.getTime());
  }
  if (windowMinutes && windowMinutes > 0) {
    return clampWindowMs(windowMinutes * MINUTE_MS);
  }
  return clampWindowMs(env.ROTATION_DEFAULT_DEADLINE_DAYS * DAY_MS);
}

/** End of the schedule period a turn created at `createdAt` belongs to. */
function periodEndFor(cronSchedule: string, createdAt: Date): Date {
  return nextCronTick(cronSchedule, createdAt);
}

/**
 * Whether the next turn may start yet. Unscheduled chores move on immediately;
 * scheduled chores wait for the current period to end.
 */
export function isNextCycleDue(
  cronSchedule: string | null | undefined,
  previousCreatedAt: Date,
  now: Date = new Date(),
): boolean {
  if (!cronSchedule) return true;
  return now.getTime() >= periodEndFor(cronSchedule, previousCreatedAt).getTime();
}

/** Deadline for the turn that follows one created at `previousCreatedAt`. */
export function computeNextRotationDeadline(
  cronSchedule: string | null | undefined,
  windowMinutes: number | null | undefined,
  previousCreatedAt: Date,
  now: Date = new Date(),
): Date {
  if (cronSchedule) {
    const periodEnd = periodEndFor(cronSchedule, previousCreatedAt);
    return nextCronTick(cronSchedule, periodEnd > now ? periodEnd : now);
  }
  return new Date(now.getTime() + choreWindowMs(null, windowMinutes, now));
}

/**
 * Deadline after a chore changes hands mid-turn. The turn keeps its deadline,
 * but the new assignee always gets at least REASSIGN_GRACE_MS (or the whole
 * window, for chores shorter than that). Never shortens a deadline.
 */
export function computeReassignmentDeadline(
  currentDeadline: Date,
  cronSchedule: string | null | undefined,
  windowMinutes: number | null | undefined,
  now: Date = new Date(),
): Date {
  const grace = Math.min(REASSIGN_GRACE_MS, choreWindowMs(cronSchedule, windowMinutes, now));
  const floor = now.getTime() + grace;
  return currentDeadline.getTime() >= floor ? currentDeadline : new Date(floor);
}
