// =============================================================================
// Worker–Inspector Collaboration Hook
// =============================================================================

import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/constants/queryKeys'
import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'

export interface WorkersInspectorsMatrixItem {
  workerId:      string
  workerName:    string
  inspectorId:   string
  inspectorName: string
  jobs:          number
  lastActivity:  string | null   // YYYY-MM-DD
}

export function useWorkersInspectors(range?: { from: string; to: string } | null) {
  const params = range ? { from: range.from, to: range.to } : {}
  return useQuery<WorkersInspectorsMatrixItem[]>({
    queryKey: queryKeys.reports.workersInspectors(range ?? undefined),
    queryFn:  async () => {
      const res = await apiClient.get<{ data: WorkersInspectorsMatrixItem[] }>(
        ENDPOINTS.REPORTS.WORKERS_INSPECTORS,
        { params },
      )
      return res.data.data
    },
    staleTime: 5 * 60_000,
  })
}
