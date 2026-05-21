// =============================================================================
// Workers Analytics Hook
// =============================================================================

import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/constants/queryKeys'
import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'
import type { WorkerAnalyticsItem } from '../services/reports.service'

export type { WorkerAnalyticsItem }

const STALE = 5 * 60 * 1000

export function useWorkersAnalytics(range?: { from: string; to: string } | null) {
  const params = range ? { from: range.from, to: range.to } : {}
  return useQuery<WorkerAnalyticsItem[]>({
    queryKey: queryKeys.reports.workersAnalytics(range ?? undefined),
    queryFn:  async () => {
      const res = await apiClient.get<{ data: WorkerAnalyticsItem[] }>(
        ENDPOINTS.REPORTS.WORKERS_ANALYTICS,
        { params },
      )
      return res.data.data
    },
    staleTime: STALE,
  })
}
