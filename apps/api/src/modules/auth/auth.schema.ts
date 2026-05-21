// =============================================================================
// Auth Validation Schemas — apps/api/src/modules/auth/auth.schema.ts
//
// Zod schemas validate and parse request bodies before they reach the service.
// Using schema.safeParse() returns a discriminated union — no try/catch needed.
//
// All validation errors are returned as structured 400 responses with the
// 'VALIDATION_ERROR' code and a field-level error map in details.
// =============================================================================

import { z } from 'zod'

// ── POST /api/auth/login ──────────────────────────────────────────────────────

export const loginBodySchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .email('Must be a valid email address')
    .toLowerCase()          // normalise before DB lookup
    .trim(),

  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
  // NOTE: No min-length check here — that would reveal whether a bad
  // email is the issue vs a bad password. Keep the error surface minimal.
})

export type LoginBody = z.infer<typeof loginBodySchema>

// ── POST /api/auth/change-password ────────────────────────────────────────────

export const changePasswordBodySchema = z.object({
  currentPassword: z
    .string({ required_error: 'Current password is required' })
    .min(1, 'Current password is required'),

  newPassword: z
    .string({ required_error: 'New password is required' })
    .min(8,   'Password must be at least 8 characters')
    .max(128, 'Password too long')
    .regex(/[A-Z]/,          'Must contain at least one uppercase letter')
    .regex(/[0-9]/,          'Must contain at least one number')
    .regex(/[^A-Za-z0-9]/,  'Must contain at least one special character'),
})

export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>
