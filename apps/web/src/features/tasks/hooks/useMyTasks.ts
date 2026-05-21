// =============================================================================
// useMyTasks — apps/web/src/features/tasks/hooks/useMyTasks.ts
//
// Fetches the inspector's personal task buckets from GET /api/complaints/my-tasks.
// Returns:
//   overdue   — scheduledDate in the past, still ASSIGNED
//   today     — scheduledDate = today, still ASSIGNED
//   followUp  — status PENDING_FOLLOW_UP
//
// MyTask extends Complaint (list shape) with scheduledDate, so all existing
// complaint types remain unchanged.
// =============================================================================

import { useQuery }                         from '@tanstack/react-query'
import { apiClient }                        from '@/lib/api/client'
import type { Complaint }                   from '@/types/domain.types'
import type { ApiResponse }                 from '@/types/api.types'

// Extends the existing Complaint list type with the scheduledDate field that
// the /my-tasks endpoint returns (via MY_TASKS_SELECT on the backend).
export interface MyTask extends Complaint {
  scheduledDate: string | null
}

export interface MyTasksData {
  inProgress: MyTask[]
  overdue:    MyTask[]
  today:      MyTask[]
  followUp:   MyTask[]
}

export function useMyTasks() {
  return useQuery<MyTasksData>({
    queryKey: ['my-tasks'],
    queryFn:  () =>
      apiClient
        .get<ApiResponse<MyTasksData>>('/api/complaints/my-tasks')
        .then((r) => r.data.data),
    staleTime:            60_000,  // treat fresh for 1 minute
    refetchOnWindowFocus: true,
  })
}
