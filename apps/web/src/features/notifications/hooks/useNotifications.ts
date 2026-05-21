// =============================================================================
// Notifications Hook
//
// useNotifications()       — fetch + poll every 30 s, refetch on window focus
// useMarkNotificationRead()— PATCH :id/read, then invalidate the list
// =============================================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient }   from '@/lib/api/client'
import { ENDPOINTS }   from '@/lib/api/endpoints'
import { queryKeys }   from '@/constants/queryKeys'
import type { Notification } from '@/types/domain.types'
import type { ApiResponse }  from '@/types/api.types'

export function useNotifications() {
  return useQuery<Notification[]>({
    queryKey:             queryKeys.notifications.all(),
    queryFn:              async () => {
      const res = await apiClient.get<ApiResponse<Notification[]>>(ENDPOINTS.NOTIFICATIONS.LIST)
      return res.data.data
    },
    staleTime:            0,
    refetchInterval:      30_000,   // poll every 30 s
    refetchOnWindowFocus: true,     // also refetch when tab regains focus
  })
}

export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiClient
        .patch<ApiResponse<Notification>>(ENDPOINTS.NOTIFICATIONS.MARK_READ(id), {})
        .then((r) => r.data.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.notifications.all() })
    },
  })
}
