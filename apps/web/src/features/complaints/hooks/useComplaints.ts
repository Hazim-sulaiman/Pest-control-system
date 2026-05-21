import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { queryKeys } from '@/constants/queryKeys'
import { complaintsService, type ComplaintListParams } from '../services/complaints.service'
import type { ComplaintStatus } from '@/types/domain.types'

export function useComplaintStats() {
  return useQuery({
    queryKey: queryKeys.complaints.stats(),
    queryFn:  complaintsService.stats,
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
  })
}

export function useComplaints(params: ComplaintListParams) {
  return useQuery({
    queryKey: queryKeys.complaints.list(params),
    queryFn:  () => complaintsService.list(params),
  })
}

export function useComplaintDetail(id: string) {
  return useQuery({
    queryKey: queryKeys.complaints.detail(id),
    queryFn:  () => complaintsService.getById(id),
    enabled:  Boolean(id),
  })
}

export function useUpdateComplaintStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: ComplaintStatus; notes?: string }) =>
      complaintsService.updateStatus(id, status, notes),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(id) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success('Status updated successfully')
    },
    onError: () => toast.error('Failed to update status'),
  })
}

export function useAssignComplaint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, inspectorId, scheduledDate }: {
      id: string; inspectorId: string; scheduledDate?: string
    }) => complaintsService.assign(id, inspectorId, scheduledDate),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(id) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      qc.invalidateQueries({ queryKey: queryKeys.assignments.all() })
      toast.success('Complaint assigned successfully')
    },
    onError: () => toast.error('Failed to assign complaint'),
  })
}

export function useCreateComplaint() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: complaintsService.create,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success('Complaint registered successfully')
    },
    onError: () => toast.error('Failed to register complaint'),
  })
}

export function useCloseComplaint(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (notes: string) => complaintsService.close(id, notes),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(id) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success('Complaint closed successfully')
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message ?? 'Failed to close complaint'
      toast.error(msg)
    },
  })
}

export function usePostponeComplaint(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (reason?: string) => complaintsService.postpone(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(id) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success('Complaint postponed')
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message ?? 'Failed to postpone complaint'
      toast.error(msg)
    },
  })
}

export function useCancelComplaint(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (reason: string) => complaintsService.cancel(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(id) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success('Complaint cancelled')
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message ?? 'Failed to cancel complaint'
      toast.error(msg)
    },
  })
}

export function useApproveComplaint(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ decision, notes }: { decision: 'APPROVED' | 'RETURNED'; notes?: string }) =>
      complaintsService.approve(id, decision, notes),
    onSuccess: (_, { decision }) => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(id) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success(decision === 'APPROVED' ? 'Complaint approved and closed' : 'Complaint returned for review')
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message ?? 'Failed to process decision'
      toast.error(msg)
    },
  })
}
