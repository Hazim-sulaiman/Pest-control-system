// =============================================================================
// Work Period Stats Hook
// =============================================================================

import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/constants/queryKeys'
import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'

export interface WorkPeriodStats {
  day:             number
  night:           number
  total:           number
  hasData:         boolean
  dayPercentage:   number
  nightPercentage: number
}

export function useWorkPeriodStats() {
  return useQuery<WorkPeriodStats>({
    queryKey: queryKeys.reports.workPeriod(),
    queryFn:  async () => {
      const res = await apiClient.get<{ data: WorkPeriodStats }>(ENDPOINTS.REPORTS.WORK_PERIOD)
      return res.data.data
    },
    staleTime: 5 * 60_000,
  })
}
