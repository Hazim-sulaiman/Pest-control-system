// =============================================================================
// Complaint Schemas — apps/api/src/modules/complaints/complaints.schema.ts
// =============================================================================

import { z } from 'zod'

// ── Shared status / severity enums ────────────────────────────────────────────

const COMPLAINT_STATUSES = [
  'NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_FOLLOW_UP', 'RESOLVED', 'CLOSED',
  'POSTPONED', 'CANCELLED',
] as const

const SEVERITY_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const

// ── Complainant sub-schema ─────────────────────────────────────────────────────
export const complainantInputSchema = z.object({
  fullName:    z.string().min(2, 'Name must be at least 2 characters').max(255).trim(),
  // Exactly 8 numeric digits (Phase 4B requirement)
  phoneNumber: z.string()
    .regex(/^\d{8}$/, 'Phone number must be exactly 8 digits')
    .trim(),
  alternatePhone: z.string().max(20).trim().optional(),
  email:          z.string().email('Invalid email address').toLowerCase().trim().optional(),
  preferredContactMethod: z
    .enum(['phone', 'email', 'in_person'], {
      errorMap: () => ({ message: "Must be 'phone', 'email', or 'in_person'" }),
    })
    .default('phone'),
  notes: z.string().max(1000, 'Notes must be 1000 characters or fewer').trim().optional(),
})

// ── Address sub-schema ────────────────────────────────────────────────────────
export const addressInputSchema = z.object({
  streetAddress: z.string()
    .min(3,   'Street address is too short')
    .max(500, 'Street address must be 500 characters or fewer')
    .trim(),
  buildingNumber: z.string().max(50).trim().optional(),
  districtId:     z.string().uuid('districtId must be a valid UUID'),
  areaId:         z.string().uuid('areaId must be a valid UUID').optional(),
  gpsLatitude:    z.number().min(-90).max(90).optional(),
  gpsLongitude:   z.number().min(-180).max(180).optional(),
  locationNotes:  z.string().max(500).trim().optional(),
})

// ── POST /api/complaints ───────────────────────────────────────────────────────
export const createComplaintBodySchema = z.object({
  complainant: complainantInputSchema.optional(),
  // address is optional since Phase 4B — location section removed from intake form.
  // Still accepted for backward compatibility with existing integrations.
  address:     addressInputSchema.optional(),
  pestTypeId:  z.string().uuid('pestTypeId must be a valid UUID'),
  severity:    z.enum(SEVERITY_LEVELS, {
    errorMap: () => ({ message: "severity must be 'LOW', 'MEDIUM', 'HIGH', or 'CRITICAL'" }),
  }),
  description: z.string()
    .min(10,   'Description must be at least 10 characters')
    .max(5000, 'Description must be 5000 characters or fewer')
    .trim(),
  receivedAt: z.string().datetime({ message: 'receivedAt must be an ISO 8601 datetime string' }).optional(),

  // ── Operational fields (Phase 4 / 4B / 4C) ──────────────────────────────
  // Revised unit picker: numeric "1"–"200" or "Hospital" (Phase 4B)
  // Phase 4C: unitNumber is now REQUIRED — empty value is rejected.
  unitNumber:   z.string()
    .min(1, 'unitNumber is required')
    .refine(
      (v) => v === 'Hospital' || (/^\d+$/.test(v) && +v >= 1 && +v <= 200),
      { message: 'unitNumber must be 1–200 or "Hospital"' },
    ),
  // Section/location inside the unit — free text (Hospital) or fixed option (others)
  unitLocation: z.string().trim().max(500).optional(),
  // Reporter name — person who called/walked in, if different from complainant
  reporterName: z.string().trim().max(255).optional(),
  // Staff member who received the complaint at intake
  receivedBy:   z.string().uuid('receivedBy must be a valid UUID').optional(),
  // Planned/confirmed action execution date (YYYY-MM-DD)
  actionDate:   z.string().date('actionDate must be YYYY-MM-DD').optional(),
  // categoryId removed from intake form (Phase 4C) — DB column is retained for
  // historical data; the field is no longer accepted on new complaint creation.
  // Coordinator's summary of planned or taken action
  actionNotes:  z.string().trim().max(5000).optional(),
  // When pestTypeId refers to the "Other" pest type, provide the actual pest name here.
  // The service will find an existing pest type (case-insensitive) or create a new one.
  customPestName: z.string().trim().min(2, 'customPestName must be at least 2 characters').max(255).optional(),
  // Complainant's job title / organisational position (Phase 4C — optional)
  complainantPosition: z.string().trim().max(255).optional(),
})

export type CreateComplaintBody = z.infer<typeof createComplaintBodySchema>

// ── GET /api/complaints ────────────────────────────────────────────────────────
// Query params: status/severity accept multi-value (?status=NEW&status=ASSIGNED)
// Fastify parses repeated query params as arrays, but single params as strings.
// z.preprocess normalises both to always be an array (or undefined).

const multiEnum = <T extends string>(values: readonly [T, ...T[]]) =>
  z.preprocess(
    (v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]),
    z.array(z.enum(values)).optional(),
  )

export const listComplaintsQuerySchema = z.object({
  page:   z.coerce.number().int().positive().default(1),
  limit:  z.coerce.number().int().min(1).max(100).default(25),
  // Empty string from frontend (search box cleared) is treated as "no filter"
  search: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().min(1).optional(),
  ),

  status:   multiEnum(COMPLAINT_STATUSES),
  severity: multiEnum(SEVERITY_LEVELS),

  districtId: z.string().uuid().optional(),
  assignedTo: z.string().uuid().optional(),

  // ISO 8601 date strings — inclusive range on receivedAt
  dateFrom: z.string().datetime({ offset: true }).optional(),
  dateTo:   z.string().datetime({ offset: true }).optional(),

  sortBy:  z.enum(['receivedAt', 'status', 'severity', 'complaintNumber']).default('receivedAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),

  // Filter by the work period recorded on any field report of the complaint
  workPeriod: z.enum(['DAY', 'NIGHT']).optional(),
})

export type ListComplaintsQuery = z.infer<typeof listComplaintsQuerySchema>

// ── PATCH /api/complaints/:id/status ──────────────────────────────────────────
export const updateStatusBodySchema = z.object({
  status: z.enum(COMPLAINT_STATUSES, {
    errorMap: () => ({ message: `status must be one of: ${COMPLAINT_STATUSES.join(', ')}` }),
  }),
  // Optional notes are stored in the status history row
  notes: z.string().trim().max(2000).optional(),
})

export type UpdateStatusBody = z.infer<typeof updateStatusBodySchema>

// ── POST /api/complaints/:id/assign ───────────────────────────────────────────
export const assignComplaintBodySchema = z.object({
  inspectorId: z.string().uuid('inspectorId must be a valid UUID'),
  // Optional scheduling metadata — can be set together with assignment
  scheduledDate:       z.string().date('scheduledDate must be YYYY-MM-DD').optional(),
  scheduledTimeWindow: z.enum(['AM', 'PM', 'FULL_DAY']).optional(),
})
  // scheduledTimeWindow requires scheduledDate
  .refine(
    (d) => !(d.scheduledTimeWindow && !d.scheduledDate),
    { message: 'scheduledDate is required when scheduledTimeWindow is set', path: ['scheduledDate'] },
  )

export type AssignComplaintBody = z.infer<typeof assignComplaintBodySchema>

// ── POST /api/complaints/:id/approve ──────────────────────────────────────────
export const approveComplaintBodySchema = z.object({
  decision: z.enum(['APPROVED', 'RETURNED'], {
    errorMap: () => ({ message: "decision must be 'APPROVED' or 'RETURNED'" }),
  }),
  // notes: optional for APPROVED, required for RETURNED (validated via refine)
  notes: z.string().trim().min(5, 'notes must be at least 5 characters').max(2000).optional(),
}).refine(
  (d) => !(d.decision === 'RETURNED' && !d.notes),
  { message: 'notes are required when returning a complaint', path: ['notes'] },
)

export type ApproveComplaintBody = z.infer<typeof approveComplaintBodySchema>

// ── POST /api/complaints/:id/close ────────────────────────────────────────────
export const closeComplaintBodySchema = z.object({
  notes: z.string().trim().min(5, 'Closure notes must be at least 5 characters').max(2000),
})

export type CloseComplaintBody = z.infer<typeof closeComplaintBodySchema>

// ── POST /api/complaints/:id/postpone ─────────────────────────────────────────
export const postponeComplaintBodySchema = z.object({
  reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(2000).optional(),
})

export type PostponeComplaintBody = z.infer<typeof postponeComplaintBodySchema>

// ── POST /api/complaints/:id/cancel ───────────────────────────────────────────
export const cancelComplaintBodySchema = z.object({
  reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(2000),
})

export type CancelComplaintBody = z.infer<typeof cancelComplaintBodySchema>
