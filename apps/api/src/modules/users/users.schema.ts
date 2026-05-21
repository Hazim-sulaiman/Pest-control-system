// =============================================================================
// User Management Schemas — apps/api/src/modules/users/users.schema.ts
// =============================================================================

import { z } from 'zod'

const ROLES = ['ADMIN_CLERK', 'INSPECTOR', 'COORDINATOR', 'SUPERVISOR', 'DIRECTOR', 'SYSTEM_ADMIN'] as const

// ── GET /api/users ─────────────────────────────────────────────────────────────

export const listUsersQuerySchema = z.object({
  search:   z.string().trim().optional(),
  role:     z.enum(ROLES).optional(),
  isActive: z.enum(['true', 'false']).optional().transform(v =>
    v === undefined ? undefined : v === 'true'
  ),
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>

// ── POST /api/users ────────────────────────────────────────────────────────────

export const createUserBodySchema = z.object({
  fullName:   z.string().min(2).max(255).trim(),
  email:      z.string().email().toLowerCase().trim(),
  role:       z.enum(ROLES),
  districtId: z.string().uuid().optional(),
  employeeId: z.string().max(20).trim().optional(),
})

export type CreateUserBody = z.infer<typeof createUserBodySchema>

// ── PUT /api/users/:id ────────────────────────────────────────────────────────

export const updateUserBodySchema = z.object({
  fullName:   z.string().min(2).max(255).trim().optional(),
  email:      z.string().email().toLowerCase().trim().optional(),
  role:       z.enum(ROLES).optional(),
  districtId: z.string().uuid().nullable().optional(),
  employeeId: z.string().max(20).trim().nullable().optional(),
}).refine(obj => Object.keys(obj).length > 0, {
  message: 'At least one field must be provided',
})

export type UpdateUserBody = z.infer<typeof updateUserBodySchema>

// ── Params ────────────────────────────────────────────────────────────────────

export const userIdParamsSchema = z.object({
  id: z.string().uuid(),
})

// ── POST /api/users/:id/deactivate | activate ─────────────────────────────────

export const changeStatusBodySchema = z.object({
  reason: z.string().max(500).trim().optional(),
})

export type ChangeStatusBody = z.infer<typeof changeStatusBodySchema>
