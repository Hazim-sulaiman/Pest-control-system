import { apiClient }  from '@/lib/api/client'
import { ENDPOINTS }   from '@/lib/api/endpoints'
import type { ApiResponse } from '@/types/api.types'
import type { FieldReport, CreateFieldReportDto, UpdateFieldReportDto } from '@/types/domain.types'

export const fieldReportsService = {
  list: (complaintId: string): Promise<FieldReport[]> =>
    apiClient
      .get<ApiResponse<FieldReport[]>>(ENDPOINTS.COMPLAINTS.FIELD_REPORTS(complaintId))
      .then((r) => r.data.data),

  create: (complaintId: string, data: CreateFieldReportDto): Promise<FieldReport> =>
    apiClient
      .post<ApiResponse<FieldReport>>(ENDPOINTS.COMPLAINTS.FIELD_REPORTS(complaintId), data)
      .then((r) => r.data.data),

  update: (complaintId: string, reportId: string, data: UpdateFieldReportDto): Promise<FieldReport> =>
    apiClient
      .patch<ApiResponse<FieldReport>>(ENDPOINTS.COMPLAINTS.FIELD_REPORT_BY_ID(complaintId, reportId), data)
      .then((r) => r.data.data),
}
