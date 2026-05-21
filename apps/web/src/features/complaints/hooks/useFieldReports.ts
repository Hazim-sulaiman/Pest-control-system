import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast }       from 'sonner'
import { queryKeys }   from '@/constants/queryKeys'
import { fieldReportsService } from '../services/fieldReports.service'
import type { CreateFieldReportDto, UpdateFieldReportDto } from '@/types/domain.types'

export function useFieldReports(complaintId: string) {
  return useQuery({
    queryKey: queryKeys.complaints.fieldReports(complaintId),
    queryFn:  () => fieldReportsService.list(complaintId),
    enabled:  Boolean(complaintId),
  })
}

export function useSubmitFieldReport(complaintId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateFieldReportDto) =>
      fieldReportsService.create(complaintId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.fieldReports(complaintId) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(complaintId) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.all() })
      toast.success('Field report submitted successfully')
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message ?? 'Failed to submit field report'
      toast.error(msg)
    },
  })
}

export function useUpdateFieldReport(complaintId: string, fieldReportId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: UpdateFieldReportDto) =>
      fieldReportsService.update(complaintId, fieldReportId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.complaints.fieldReports(complaintId) })
      qc.invalidateQueries({ queryKey: queryKeys.complaints.detail(complaintId) })
      toast.success('Field report updated successfully')
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message ?? 'Failed to update field report'
      toast.error(msg)
    },
  })
}
