// =============================================================================
// Worker Details Hook
// =============================================================================

import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/constants/queryKeys'
import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'

export interface WorkerDetailItem {
  complaintId:     string
  complaintNumber: string
  pestType:        string
  location:        string
  status:          string
  visitDate:       string   // YYYY-MM-DD
  workPeriod:      string | null
  executedAt:      string | null  // ISO timestamp
}

export function useWorkerDetails(
  workerId: string | null,
  range?:   { from: string; to: string } | null,
) {
  const params = range ? { from: range.from, to: range.to } : {}
  return useQuery<WorkerDetailItem[]>({
    queryKey: queryKeys.reports.workerDetails(workerId ?? '', range ?? undefined),
    queryFn:  async () => {
      const res = await apiClient.get<{ data: WorkerDetailItem[] }>(
        ENDPOINTS.REPORTS.WORKER_DETAILS(workerId!),
        { params },
      )
      return res.data.data
    },
    enabled:   Boolean(workerId),
    staleTime: 5 * 60_000,
  })
}
