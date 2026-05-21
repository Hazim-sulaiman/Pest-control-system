// =============================================================================
// Field Reports Schema — Zod validation for field report endpoints.
// =============================================================================

import { z } from 'zod'

export const createFieldReportBodySchema = z.object({
  // When the visit actually happened — DATE (YYYY-MM-DD), not datetime
  visitDate: z
    .string()
    .date('visitDate must be YYYY-MM-DD')
    .refine(
      (d) => new Date(d) <= new Date(),
      { message: 'visitDate cannot be in the future' },
    ),

  findings: z
    .string()
    .trim()
    .min(10, 'findings must be at least 10 characters')
    .max(10000),

  treatmentApplied: z
    .string()
    .trim()
    .min(5, 'treatmentApplied must be at least 5 characters')
    .max(5000),

  chemicalsUsed: z.string().trim().max(2000).optional(),
  areaSqm:       z.number().positive('areaSqm must be positive').optional(),

  // Inspector decision: does this complaint need a follow-up visit?
  // true  → complaint moves to PENDING_FOLLOW_UP and a follow_ups row is created
  // false → complaint moves to TREATMENT_APPLIED
  followUpRequired: z.boolean(),

  notes:    z.string().trim().max(5000).optional(),
  workers:  z.array(z.string()).optional(),

  // Work period (DAY / NIGHT) — required on new reports so analytics are reliable.
  // executedAt is optional (exact clock-time of treatment).
  workPeriod: z.enum(['DAY', 'NIGHT'], { required_error: 'workPeriod is required (DAY or NIGHT)' }),
  executedAt: z.string().datetime({ offset: true }).optional(),

  // ── Equipment / Material Used (Phase 5 — additive, optional) ─────────────
  // Each item references an equipment_materials row and records quantity, unit,
  // optional mixing details, and an optional free-text material name.
  // The array is omitted entirely for reports that pre-date this feature.
  items: z.array(
    z.object({
      equipmentMaterialId: z.string().uuid('equipmentMaterialId must be a valid UUID'),
      quantity:            z.number().positive('quantity must be greater than 0'),
      unit:                z.string().max(20),
      mixingType:          z.string().trim().max(100).optional(),
      mixingQuantity:      z.number().positive().optional(),
      materialName:        z.string().trim().max(255).optional(),
    }),
  ).optional(),
})

export type CreateFieldReportBody = z.infer<typeof createFieldReportBodySchema>

// ── PATCH /api/complaints/:complaintId/field-reports/:id ──────────────────────
// All fields are optional — only provided keys are updated.
export const updateFieldReportBodySchema = z.object({
  findings:         z.string().trim().min(10).max(10000).optional(),
  treatmentApplied: z.string().trim().min(5).max(5000).optional(),
  chemicalsUsed:    z.string().trim().max(2000).nullable().optional(),
  areaSqm:          z.number().positive().nullable().optional(),
  notes:            z.string().trim().max(5000).nullable().optional(),
  workers:          z.array(z.string()).optional(),
  workPeriod:       z.enum(['DAY', 'NIGHT']).nullable().optional(),
  executedAt:       z.string().datetime({ offset: true }).nullable().optional(),
}).strict()

export type UpdateFieldReportBody = z.infer<typeof updateFieldReportBodySchema>
