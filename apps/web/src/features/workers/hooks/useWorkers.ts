// =============================================================================
// useWorkers — fetches the list of available field workers from GET /api/workers
// =============================================================================

import { useQuery }        from '@tanstack/react-query'
import { apiClient }       from '@/lib/api/client'
import { ENDPOINTS }       from '@/lib/api/endpoints'
import type { ApiResponse } from '@/types/api.types'
import type { Worker }      from '@/types/domain.types'

export function useWorkers() {
  return useQuery<Worker[]>({
    queryKey:  ['workers'],
    queryFn:   () =>
      apiClient
        .get<ApiResponse<Worker[]>>(ENDPOINTS.WORKERS.LIST)
        .then((r) => r.data.data),
    staleTime: 5 * 60_000, // workers list rarely changes
  })
}
