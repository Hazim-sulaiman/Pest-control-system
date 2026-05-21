// =============================================================================
// Audit Schema — apps/api/src/modules/audit/audit.schema.ts
// =============================================================================

import { z } from 'zod'

const dateRx = /^\d{4}-\d{2}-\d{2}$/

export const listAuditQuerySchema = z.object({
  // Pagination
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),

  // Filters
  actorId:    z.string().uuid().optional(),
  entityType: z.string().trim().optional(),
  action:     z.string().trim().optional(),
  start:      z.string().regex(dateRx, 'start must be YYYY-MM-DD').optional(),
  end:        z.string().regex(dateRx, 'end must be YYYY-MM-DD').optional(),
})
.refine(
  (d) => !d.start || !d.end || d.start <= d.end,
  { message: 'start must be on or before end', path: ['start'] },
)

export type ListAuditQuery = z.infer<typeof listAuditQuerySchema>
