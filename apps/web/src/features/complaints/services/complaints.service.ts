import { apiClient } from '@/lib/api/client'
import { ENDPOINTS }  from '@/lib/api/endpoints'
import type { Complaint, ComplaintDetail } from '@/types/domain.types'
import type { ApiResponse, PaginatedResponse, ListParams } from '@/types/api.types'
import type { ComplaintStatus, Severity } from '@/types/domain.types'

// ── List / filter params ──────────────────────────────────────────────────────

export interface ComplaintListParams extends ListParams {
  status?:      ComplaintStatus
  severity?:    Severity
  districtId?:  string
  inspectorId?: string
  dateFrom?:    string
  dateTo?:      string
  workPeriod?:  'DAY' | 'NIGHT'
}

// ── Create complaint ──────────────────────────────────────────────────────────
// Matches the POST /api/complaints request body exactly.

export interface CreateComplaintDto {
  // Omit complainant entirely for anonymous complaints
  complainant?: {
    fullName:               string
    phoneNumber:            string
    alternatePhone?:        string
    email?:                 string
    preferredContactMethod?:'phone' | 'email' | 'in_person'
    notes?:                 string
  }
  address?: {
    streetAddress:  string
    buildingNumber?: string
    districtId:     string
    areaId?:        string
    locationNotes?: string
  }
  pestTypeId:    string
  severity:      Severity
  description:   string
  receivedAt?:   string  // ISO 8601 — when complaint was received (defaults to now)
  reporterName?: string  // PHC staff member who received the complaint
  unitNumber?:   string
  unitLocation?: string
  // categoryId removed from intake form (Phase 4C) — no longer accepted
  actionNotes?:    string
  // When pestTypeId is the "Other" placeholder, supply the actual pest name here.
  // The API will find an existing match (case-insensitive) or create a new pest type.
  customPestName?:      string
  // Complainant's job title / organisational position (Phase 4C — optional)
  complainantPosition?: string
}

// ── Create complaint response ─────────────────────────────────────────────────
// The API returns the created complaint plus optional duplicate warnings.

export interface CreatedComplaint {
  id:                  string
  complaintNumber:     string
  status:              ComplaintStatus
  severity:            Severity
  description:         string
  isRepeatInfestation: boolean
  isUrgent:            boolean
  receivedAt:          string
  createdAt:           string
  pestType:    { id: string; name: string }
  address: {
    id:             string
    streetAddress:  string
    buildingNumber: string | null
    district:       { id: string; name: string }
    area:           { id: string; name: string } | null
  }
  complainant: { id: string; fullName: string; phoneNumber: string } | null
}

export interface DuplicateWarning {
  code:    string
  message: string
  data:    Array<{ id: string; complaintNumber: string; status: ComplaintStatus }>
}

export interface CreateComplaintResponse {
  complaint:         CreatedComplaint
  duplicateWarnings: DuplicateWarning[]
}

// ── Stats ─────────────────────────────────────────────────────────────────────

export interface ComplaintStats {
  byStatus:        Record<string, number>
  totalActive:     number
  overdueCount:    number
  pendingFollowUp: number
  resolvedToday:   number
  recent: Array<{
    id:              string
    complaintNumber: string
    status:          ComplaintStatus
    severity:        string
    unitNumber:      string | null
    unitLocation:    string | null
    pestTypeName:    string
    pestTypeNameAr:  string | null
    createdAt:       string
    assigneeName:    string | null
    assigneeNameAr:  string | null
  }>
}

// ── Service ───────────────────────────────────────────────────────────────────

export const complaintsService = {
  stats: (): Promise<ComplaintStats> =>
    apiClient
      .get<ApiResponse<ComplaintStats>>(ENDPOINTS.COMPLAINTS.STATS)
      .then((r) => r.data.data),

  list: (params: ComplaintListParams): Promise<PaginatedResponse<Complaint>> =>
    apiClient
      .get<ApiResponse<PaginatedResponse<Complaint>>>(ENDPOINTS.COMPLAINTS.LIST, { params })
      .then((r) => r.data.data),

  getById: (id: string): Promise<ComplaintDetail> =>
    apiClient
      .get<ApiResponse<ComplaintDetail>>(ENDPOINTS.COMPLAINTS.DETAIL(id))
      .then((r) => r.data.data),

  create: (data: CreateComplaintDto): Promise<CreateComplaintResponse> =>
    apiClient
      .post<ApiResponse<CreatedComplaint> & { warnings?: DuplicateWarning[] }>(
        ENDPOINTS.COMPLAINTS.CREATE,
        data,
      )
      .then((r) => ({
        complaint:         r.data.data,
        duplicateWarnings: r.data.warnings ?? [],
      })),

  updateStatus: (id: string, status: ComplaintStatus, notes?: string): Promise<Complaint> =>
    apiClient
      .patch<ApiResponse<Complaint>>(ENDPOINTS.COMPLAINTS.STATUS(id), { status, notes })
      .then((r) => r.data.data),

  assign: (id: string, inspectorId: string, scheduledDate?: string): Promise<Complaint> =>
    apiClient
      .post<ApiResponse<Complaint>>(ENDPOINTS.COMPLAINTS.ASSIGN(id), { inspectorId, scheduledDate })
      .then((r) => r.data.data),

  close: (id: string, notes: string): Promise<ComplaintDetail> =>
    apiClient
      .post<ApiResponse<ComplaintDetail>>(ENDPOINTS.COMPLAINTS.CLOSE(id), { notes })
      .then((r) => r.data.data),

  postpone: (id: string, reason?: string): Promise<ComplaintDetail> =>
    apiClient
      .post<ApiResponse<ComplaintDetail>>(ENDPOINTS.COMPLAINTS.POSTPONE(id), { reason })
      .then((r) => r.data.data),

  cancel: (id: string, reason: string): Promise<ComplaintDetail> =>
    apiClient
      .post<ApiResponse<ComplaintDetail>>(ENDPOINTS.COMPLAINTS.CANCEL(id), { reason })
      .then((r) => r.data.data),

  approve: (id: string, decision: 'APPROVED' | 'RETURNED', notes?: string): Promise<ComplaintDetail> =>
    apiClient
      .post<ApiResponse<ComplaintDetail>>(ENDPOINTS.COMPLAINTS.APPROVE(id), { decision, notes })
      .then((r) => r.data.data),
}
