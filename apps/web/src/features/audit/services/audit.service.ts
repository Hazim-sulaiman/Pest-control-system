// =============================================================================
// Audit Service — apps/web/src/features/audit/services/audit.service.ts
// =============================================================================

import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'

export interface AuditLogEntry {
  id:          string
  entityType:  string
  entityId:    string
  entityLabel: string | null
  action:      string
  actorId:     string
  actorName:   string
  actorRole:   string
  actorEmail:  string
  oldValues:   Record<string, unknown> | null
  newValues:   Record<string, unknown> | null
  ipAddress:   string | null
  occurredAt:  string
}

export interface AuditMeta {
  total:      number
  page:       number
  limit:      number
  totalPages: number
}

export interface AuditListResponse {
  data: AuditLogEntry[]
  meta: AuditMeta
}

export interface AuditListParams {
  page?:       number
  limit?:      number
  actorId?:    string
  entityType?: string
  action?:     string
  start?:      string
  end?:        string
}

export const auditService = {
  list: async (params: AuditListParams): Promise<AuditListResponse> => {
    const res = await apiClient.get<{ data: AuditLogEntry[]; meta: AuditMeta }>(
      ENDPOINTS.AUDIT.LIST,
      { params },
    )
    return { data: res.data.data, meta: res.data.meta }
  },
}
