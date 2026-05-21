// =============================================================================
// Scheduling Hooks
// =============================================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { queryKeys } from '@/constants/queryKeys'
import { schedulingService, type CalendarParams, type SchedulePayload } from '../services/scheduling.service'
import type { ScheduleConflict } from '../types'

export function useCalendar(params: CalendarParams) {
  return useQuery({
    queryKey: queryKeys.schedule.calendar(params),
    queryFn:  () => schedulingService.getCalendar(params),
    staleTime: 30 * 1000,
  })
}

export function useInspectorLoad(date: string, districtId?: string) {
  return useQuery({
    queryKey: queryKeys.schedule.inspectorLoad(date, districtId),
    queryFn:  () => schedulingService.getInspectorLoad(date, districtId),
    staleTime: 30 * 1000,
  })
}

export function useScheduleComplaint(options?: {
  onConflict?: (conflicts: ScheduleConflict[]) => void
}) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: SchedulePayload }) =>
      schedulingService.schedule(id, payload),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: queryKeys.schedule.all() })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      if (result.conflicts.length > 0) {
        toast.warning('Scheduled with warnings — check conflict details')
      } else {
        toast.success('Complaint scheduled')
      }
    },
    onError: (err: unknown) => {
      const apiErr = err as { response?: { data?: { error?: { message?: string; conflicts?: ScheduleConflict[] } } } }
      const conflicts = apiErr?.response?.data?.error?.conflicts
      if (conflicts && conflicts.length > 0 && options?.onConflict) {
        options.onConflict(conflicts)
      } else {
        const msg = apiErr?.response?.data?.error?.message ?? 'Failed to schedule complaint'
        toast.error(msg)
      }
    },
  })
}

export function useRescheduleComplaint(options?: {
  onConflict?: (conflicts: ScheduleConflict[]) => void
}) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: SchedulePayload & { reason?: string } }) =>
      schedulingService.reschedule(id, payload),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: queryKeys.schedule.all() })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      if (result.conflicts.length > 0) {
        toast.warning('Rescheduled with warnings')
      } else {
        toast.success('Complaint rescheduled')
      }
    },
    onError: (err: unknown) => {
      const apiErr = err as { response?: { data?: { error?: { message?: string; conflicts?: ScheduleConflict[] } } } }
      const conflicts = apiErr?.response?.data?.error?.conflicts
      if (conflicts && conflicts.length > 0 && options?.onConflict) {
        options.onConflict(conflicts)
      } else {
        const msg = apiErr?.response?.data?.error?.message ?? 'Failed to reschedule complaint'
        toast.error(msg)
      }
    },
  })
}

export function useInspectorUnavailability(inspectorId: string | null) {
  return useQuery({
    queryKey: queryKeys.schedule.unavailability(inspectorId ?? ''),
    queryFn:  () => schedulingService.listUnavailability(inspectorId!),
    enabled:  Boolean(inspectorId),
    staleTime: 30 * 1000,
  })
}

export function useCreateUnavailability() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: {
      inspectorId:     string
      unavailableDate: string
      reason?:         'leave' | 'training' | 'sick' | 'other'
      notes?:          string
    }) => schedulingService.createUnavailability(payload),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: queryKeys.schedule.unavailability(vars.inspectorId) })
      qc.invalidateQueries({ queryKey: queryKeys.schedule.all() })
      toast.success('Unavailability recorded')
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message ?? 'Failed to save unavailability'
      toast.error(msg)
    },
  })
}

export function useDeleteUnavailability(inspectorId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => schedulingService.deleteUnavailability(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.schedule.unavailability(inspectorId) })
      qc.invalidateQueries({ queryKey: queryKeys.schedule.all() })
      toast.success('Unavailability removed')
    },
    onError: () => toast.error('Failed to remove unavailability'),
  })
}

export function useUnscheduleComplaint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      schedulingService.unschedule(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.schedule.all() })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success('Complaint removed from schedule')
    },
    onError: () => toast.error('Failed to unschedule complaint'),
  })
}
