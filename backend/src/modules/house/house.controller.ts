/**
 * =============================================================================
 * House Controller — HTTP Handler Layer
 * =============================================================================
 * Thin controller for house-related endpoints.
 * Delegates all logic to house.service.ts.
 * =============================================================================
 */

import { Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/api-response';
import { NotFoundError } from '../../shared/utils/app-error';
import * as houseService from './house.service';
import { reconcileSubmittedTasks } from '../voting/voting.service';
import { handOffOpenTasksForMember } from '../tasks/tasks.service';
import { logger } from '../../shared/utils/logger';
import { getHouseDashboard as loadHouseDashboard } from './house.dashboard.service';
import type {
  CreateHouseInput,
  HouseIdParams,
  MemberParams,
  UpdateMemberStatusInput,
  UpdateMemberRoleInput,
  AddMemberByEmailInput,
  UpdateHouseInput,
} from './house.schema';

/**
 * POST /api/houses
 * Creates a new house. The authenticated user becomes the admin.
 */
export async function createHouse(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { name } = req.body as CreateHouseInput;

  const house = await houseService.createHouse(userId, name);

  sendSuccess(res, house, 201);
}

/**
 * POST /api/houses/:id/join
 * Adds the authenticated user to the house.
 */
export async function joinHouse(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;

  const house = await houseService.joinHouse(userId, houseId);

  sendSuccess(res, house);
}

/**
 * GET /api/houses/:id
 * Returns the house with its members. Requires membership.
 */
export async function getHouse(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;

  const house = await houseService.getHouse(userId, houseId);

  sendSuccess(res, house);
}

/**
 * GET /api/houses
 * Returns all houses the authenticated user belongs to.
 */
export async function getUserHouses(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;

  const houses = await houseService.getUserHouses(userId);

  sendSuccess(res, houses);
}

/**
 * POST /api/houses/join
 * Joins a house by invite code. Body: { inviteCode: string }
 */
export async function joinByInviteCode(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { inviteCode } = req.body as { inviteCode: string };

  const house = await houseService.joinByInviteCode(userId, inviteCode);

  sendSuccess(res, house);
}

/**
 * POST /api/houses/:id/members/email
 * Add a member to a house by their email address.
 * Admin only.
 */
export async function addMemberByEmail(req: Request, res: Response): Promise<void> {
  const requestingUserId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;
  const { email } = req.body as AddMemberByEmailInput;

  const house = await houseService.addMemberByEmail(requestingUserId, houseId, email);

  sendSuccess(res, house);
}

/**
 * PATCH /api/houses/:id/members/:userId
 * Update member status. Admin for others; self for leave/vacation.
 */
/**
 * After a member leaves or goes on leave:
 *   - hand their open chores to the other members, so they are not penalised
 *     for chores they can no longer do and the chores are not stuck;
 *   - finalize pending votes, since a lower voter count can push them over
 *     the majority threshold.
 * Failures are logged, not surfaced — the status change itself has already
 * succeeded and the hourly sweeper retries the vote reconciliation.
 */
async function reconcileAfterMembershipChange(
  houseId: string,
  userId: string,
  status: 'active' | 'on_leave' | 'inactive',
): Promise<void> {
  if (status !== 'active') {
    await handOffOpenTasksForMember(houseId, userId, status).catch((err) =>
      logger.error({ err, houseId, userId }, 'Handing off chores after membership change failed'),
    );
  }
  await reconcileSubmittedTasks(houseId).catch((err) =>
    logger.error({ err, houseId }, 'Vote reconciliation after membership change failed'),
  );
}

export async function updateMemberStatus(req: Request, res: Response): Promise<void> {
  const requestingUserId = req.user!.userId;
  const { id: houseId, userId } = req.params as unknown as MemberParams;
  const { status } = req.body as UpdateMemberStatusInput;

  const member = await houseService.updateMemberStatus(requestingUserId, houseId, userId, status);
  await reconcileAfterMembershipChange(houseId, userId, status);

  sendSuccess(res, member);
}

/**
 * PATCH /api/houses/:id/members/:userId/role
 * Make a member an admin, or an admin a regular member (admins only).
 */
export async function updateMemberRole(req: Request, res: Response): Promise<void> {
  const requestingUserId = req.user!.userId;
  const { id: houseId, userId } = req.params as unknown as MemberParams;
  const { role } = req.body as UpdateMemberRoleInput;

  const member = await houseService.updateMemberRole(requestingUserId, houseId, userId, role);
  sendSuccess(res, member);
}

/**
 * PATCH /api/houses/:id
 * Rename the house. Admins only.
 */
export async function updateHouse(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;
  const { name } = req.body as UpdateHouseInput;

  const house = await houseService.updateHouse(userId, houseId, { name });

  sendSuccess(res, house);
}

/**
 * POST /api/houses/:id/invite-code
 * Replace the invite code; the old one stops working. Admins only.
 */
export async function regenerateInviteCode(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;

  const house = await houseService.regenerateInviteCode(userId, houseId);

  sendSuccess(res, house);
}

/**
 * DELETE /api/houses/:id
 * Delete the house and everything in it. Admins only.
 */
export async function deleteHouse(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;

  await houseService.deleteHouse(userId, houseId);

  sendSuccess(res, { deleted: true, houseId });
}

/**
 * POST /api/houses/:id/leave
 * Leave the house (self-deactivate membership).
 */
export async function leaveHouse(req: Request, res: Response): Promise<void> {
  const requestingUserId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;

  const member = await houseService.updateMemberStatus(
    requestingUserId,
    houseId,
    requestingUserId,
    'inactive',
  );
  await reconcileAfterMembershipChange(houseId, requestingUserId, 'inactive');

  sendSuccess(res, member);
}

/**
 * GET /api/houses/:id/dashboard
 * Returns house, tasks, and vote statuses in one response.
 */
export async function getHouseDashboard(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { id: houseId } = req.params as unknown as HouseIdParams;
  const statusFilter = (req.query.statusFilter as 'active' | 'all' | undefined) ?? 'active';

  const data = await loadHouseDashboard(userId, houseId, statusFilter);

  if (!data) {
    throw NotFoundError('House');
  }

  sendSuccess(res, data);
}
