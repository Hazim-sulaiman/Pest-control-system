// =============================================================================
// Reports Schemas — apps/api/src/modules/reports/reports.schema.ts
// =============================================================================

import { z } from 'zod'

const dateRx = /^\d{4}-\d{2}-\d{2}$/

// ── Shared filter schema (all report endpoints share this base) ───────────────

export const reportFiltersSchema = z
  .object({
    start:       z.string().regex(dateRx, 'start must be YYYY-MM-DD'),
    end:         z.string().regex(dateRx, 'end must be YYYY-MM-DD'),
    districtId:  z.string().uuid().optional(),
    unitId:      z.string().uuid().optional(),
    pestTypeId:  z.string().uuid().optional(),
    inspectorId: z.string().uuid().optional(),
    // Comma-separated severity_level values e.g. "HIGH,CRITICAL"
    severity:    z.string().optional(),
  })
  .refine((d) => d.start <= d.end, {
    message: 'start must be on or before end',
    path:    ['start'],
  })
  .refine(
    (d) => {
      const ms   = new Date(d.end).getTime() - new Date(d.start).getTime()
      const days = ms / (1000 * 86400)
      return days <= 366
    },
    { message: 'Date range cannot exceed 366 days', path: ['end'] },
  )

export type ReportFilters = z.infer<typeof reportFiltersSchema>
