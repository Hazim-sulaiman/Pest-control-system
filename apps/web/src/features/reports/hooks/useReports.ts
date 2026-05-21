// =============================================================================
// Reports Hooks — apps/web/src/features/reports/hooks/useReports.ts
// =============================================================================

import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/constants/queryKeys'
import { reportsService, type ReportParams } from '../services/reports.service'
import { complaintsService } from '@/features/complaints/services/complaints.service'

// 5-minute stale time — report data doesn't change in real-time
const STALE = 5 * 60 * 1000

export function useKpis(params: ReportParams) {
  return useQuery({
    queryKey: queryKeys.reports.kpis(params),
    queryFn:  () => reportsService.getKpis(params),
    staleTime: STALE,
    enabled:  Boolean(params.start && params.end),
  })
}

export function useComplaintsByStatus(params: ReportParams) {
  return useQuery({
    queryKey: queryKeys.reports.complaintsByStatus(params),
    queryFn:  () => reportsService.getComplaintsByStatus(params),
    staleTime: STALE,
    enabled:  Boolean(params.start && params.end),
  })
}

export function useInspectorProductivity(params: ReportParams) {
  return useQuery({
    queryKey: queryKeys.reports.inspectorProductivity(params),
    queryFn:  () => reportsService.getInspectorProductivity(params),
    staleTime: STALE,
    enabled:  Boolean(params.start && params.end),
  })
}

export function useResponseTime(params: ReportParams) {
  return useQuery({
    queryKey: queryKeys.reports.responseTime(params),
    queryFn:  () => reportsService.getResponseTime(params),
    staleTime: STALE,
    enabled:  Boolean(params.start && params.end),
  })
}

export function useFollowUpCompletion(params: ReportParams) {
  return useQuery({
    queryKey: queryKeys.reports.followUpCompletion(params),
    queryFn:  () => reportsService.getFollowUpCompletion(params),
    staleTime: STALE,
    enabled:  Boolean(params.start && params.end),
  })
}

// ── Pest type raw complaints (frontend-only, no backend changes) ──────────────
// Fetches the most recent 100 complaints in the period (API max = 100).
// Returns raw Complaint[] so the component can filter by workPeriod locally
// without triggering additional API calls.

import type { Complaint } from '@/types/domain.types'

export function usePestTypeAggregation(params: ReportParams) {
  return useQuery({
    queryKey: queryKeys.reports.pestTypeAggregation(params),
    queryFn: async (): Promise<{ complaints: Complaint[]; total: number }> => {
      // Backend requires full ISO datetime strings (z.string().datetime({ offset: true }))
      // Convert YYYY-MM-DD → ISO range that covers the full day in UTC.
      const result = await complaintsService.list({
        dateFrom: `${params.start}T00:00:00.000Z`,
        dateTo:   `${params.end}T23:59:59.999Z`,
        limit:    100,
        page:     1,
      })
      return { complaints: result.data, total: result.meta.total }
    },
    staleTime: STALE,
    enabled:  Boolean(params.start && params.end),
  })
}
