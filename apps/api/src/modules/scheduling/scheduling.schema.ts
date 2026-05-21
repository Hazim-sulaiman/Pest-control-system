// =============================================================================
// Scheduling Schemas — apps/api/src/modules/scheduling/scheduling.schema.ts
// =============================================================================

import { z } from 'zod'

const TIME_WINDOWS = ['AM', 'PM', 'FULL_DAY'] as const

// ── GET /api/schedule/calendar ────────────────────────────────────────────────

export const calendarQuerySchema = z.object({
  // ISO date strings: YYYY-MM-DD
  start:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'start must be YYYY-MM-DD'),
  end:         z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'end must be YYYY-MM-DD'),
  inspectorId: z.string().uuid().optional(),
  districtId:  z.string().uuid().optional(),
})

export type CalendarQuery = z.infer<typeof calendarQuerySchema>

// ── POST /api/complaints/:id/schedule ─────────────────────────────────────────

export const scheduleComplaintBodySchema = z.object({
  scheduledDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'scheduledDate must be YYYY-MM-DD'),
  scheduledTimeWindow: z.enum(TIME_WINDOWS, {
    errorMap: () => ({ message: "scheduledTimeWindow must be 'AM', 'PM', or 'FULL_DAY'" }),
  }).optional(),
  // Override conflict check (privileged users only)
  force: z.boolean().default(false),
})

export type ScheduleComplaintBody = z.infer<typeof scheduleComplaintBodySchema>

// ── POST /api/complaints/:id/reschedule ───────────────────────────────────────

export const rescheduleComplaintBodySchema = z.object({
  scheduledDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'scheduledDate must be YYYY-MM-DD'),
  scheduledTimeWindow: z.enum(TIME_WINDOWS, {
    errorMap: () => ({ message: "scheduledTimeWindow must be 'AM', 'PM', or 'FULL_DAY'" }),
  }).optional(),
  reason: z.string().min(3, 'Reason must be at least 3 characters').max(500).trim().optional(),
  force:  z.boolean().default(false),
})

export type RescheduleComplaintBody = z.infer<typeof rescheduleComplaintBodySchema>

// ── POST /api/complaints/:id/unschedule ───────────────────────────────────────

export const unscheduleComplaintBodySchema = z.object({
  reason: z.string().min(3).max(500).trim().optional(),
})

export type UnscheduleComplaintBody = z.infer<typeof unscheduleComplaintBodySchema>

// ── POST /api/schedule/unavailability ─────────────────────────────────────────

export const createUnavailabilityBodySchema = z.object({
  inspectorId:     z.string().uuid(),
  unavailableDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'unavailableDate must be YYYY-MM-DD'),
  reason:          z.enum(['leave', 'training', 'sick', 'other']).optional(),
  notes:           z.string().max(500).trim().optional(),
})

export type CreateUnavailabilityBody = z.infer<typeof createUnavailabilityBodySchema>

// ── DELETE /api/schedule/unavailability/:id ───────────────────────────────────

export const deleteUnavailabilityParamsSchema = z.object({
  id: z.string().uuid(),
})

// ── GET /api/schedule/inspectors ─────────────────────────────────────────────

export const inspectorLoadQuerySchema = z.object({
  date:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  districtId: z.string().uuid().optional(),
})

export type InspectorLoadQuery = z.infer<typeof inspectorLoadQuerySchema>

// ── GET /api/schedule/unavailability ─────────────────────────────────────────

export const listUnavailabilityQuerySchema = z.object({
  inspectorId: z.string().uuid(),
  from:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to:          z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export type ListUnavailabilityQuery = z.infer<typeof listUnavailabilityQuerySchema>

// ── Conflict result types (used by service + routes) ─────────────────────────

export type ConflictSeverity = 'ERROR' | 'WARNING'

export interface ScheduleConflict {
  code:     string
  severity: ConflictSeverity
  message:  string
}
