/**
 * =============================================================================
 * House Validation Schemas — Zod
 * =============================================================================
 * Input validation for house-related endpoints.
 * =============================================================================
 */

import { z } from 'zod';

// ---- Create House ----

export const createHouseSchema = z.object({
  name: z
    .string()
    .min(2, 'House name must be at least 2 characters')
    .max(100, 'House name must be at most 100 characters')
    .trim(),
});

export type CreateHouseInput = z.infer<typeof createHouseSchema>;

// ---- Update House (admin) ----

export const updateHouseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'House name must be at least 2 characters')
    .max(100, 'House name must be at most 100 characters'),
});

export type UpdateHouseInput = z.infer<typeof updateHouseSchema>;

// ---- Join House ----

export const joinHouseParamsSchema = z.object({
  id: z.string().uuid('Invalid house ID'),
});

export type JoinHouseParams = z.infer<typeof joinHouseParamsSchema>;

// ---- Add Member by Email ----

export const addMemberByEmailSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export type AddMemberByEmailInput = z.infer<typeof addMemberByEmailSchema>;

// ---- House ID Param (reusable) ----

export const houseIdParamsSchema = z.object({
  id: z.string().uuid('Invalid house ID'),
});

export type HouseIdParams = z.infer<typeof houseIdParamsSchema>;

// ---- Member Status Update ----

export const updateMemberStatusBodySchema = z.object({
  status: z.enum(['active', 'on_leave', 'inactive']),
});

export type UpdateMemberStatusInput = z.infer<typeof updateMemberStatusBodySchema>;

export const updateMemberRoleBodySchema = z.object({
  role: z.enum(['admin', 'member']),
});

export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleBodySchema>;

export const memberParamsSchema = z.object({
  id: z.string().uuid('Invalid house ID'),
  userId: z.string().uuid('Invalid user ID'),
});

export type MemberParams = z.infer<typeof memberParamsSchema>;
