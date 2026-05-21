// =============================================================================
// Reports Service — apps/web/src/features/reports/services/reports.service.ts
// =============================================================================

import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'

// ── Shared filter params ──────────────────────────────────────────────────────

export interface ReportParams {
  start:        string
  end:          string
  districtId?:  string
  unitId?:      string
  pestTypeId?:  string
  inspectorId?: string
  severity?:    string
}

// ── KPI types ─────────────────────────────────────────────────────────────────

export interface KpiCurrent {
  total:           number
  resolved:        number
  resolutionRate:  number | null
  avgResponseH:    number | null
  avgResolutionH:  number | null
  backlog:         number
}

export interface KpiChanges {
  total:          number | null
  resolutionRate: number | null
  avgResponseH:   number | null
  avgResolutionH: number | null
  backlog:        number | null
}

export interface KpisData {
  current:    KpiCurrent
  changes:    KpiChanges
  period:     { start: string; end: string }
  prevPeriod: { start: string; end: string }
}

// ── Status types ──────────────────────────────────────────────────────────────

export interface StatusSnapshotItem {
  status:     string
  count:      number
  percentage: number
}

export interface ComplaintsByStatusData {
  data:   StatusSnapshotItem[]
  total:  number
  period: { start: string; end: string }
}

// ── Inspector productivity types ──────────────────────────────────────────────

export interface InspectorProductivityItem {
  id:             string
  fullName:       string
  employeeId:     string | null
  assignedCount:  number
  resolvedCount:  number
  reportCount:    number
  avgResponseH:   number | null
  resolutionRate: number | null
}

export interface InspectorProductivityData {
  data:   InspectorProductivityItem[]
  period: { start: string; end: string }
}

// ── Response Time types ───────────────────────────────────────────────────────

export interface TrendPoint {
  period:         string
  avgResponseH:   number | null
  avgResolutionH: number | null
  total:          number
}

export interface SlaBreach {
  severity:   string
  total:      number
  breached:   number
  breachRate: number | null
}

export interface ResponseTimeData {
  trend:     TrendPoint[]
  slaBreach: SlaBreach[]
  bucket:    'day' | 'week' | 'month'
  period:    { start: string; end: string }
}

// ── Follow-up types ───────────────────────────────────────────────────────────

export interface FollowUpSummaryItem {
  status:     'on_time' | 'late' | 'pending' | 'overdue'
  count:      number
  percentage: number
}

export interface FollowUpInspectorRow {
  id:             string
  fullName:       string
  employeeId:     string | null
  onTime:         number
  late:           number
  pending:        number
  overdue:        number
  total:          number
  completionRate: number | null
  onTimeRate:     number | null
}

export interface FollowUpData {
  summary:     FollowUpSummaryItem[]
  byInspector: FollowUpInspectorRow[]
  period:      { start: string; end: string }
}

// ── Service ───────────────────────────────────────────────────────────────────

export const reportsService = {
  getKpis: async (params: ReportParams): Promise<KpisData> => {
    const res = await apiClient.get<{ data: KpisData }>(ENDPOINTS.REPORTS.KPIS, {
      params,
    })
    return res.data.data
  },

  getComplaintsByStatus: async (params: ReportParams): Promise<ComplaintsByStatusData> => {
    const res = await apiClient.get<{ data: ComplaintsByStatusData }>(
      ENDPOINTS.REPORTS.COMPLAINTS_BY_STATUS,
      { params },
    )
    return res.data.data
  },

  getInspectorProductivity: async (
    params: ReportParams,
  ): Promise<InspectorProductivityData> => {
    const res = await apiClient.get<{ data: InspectorProductivityData }>(
      ENDPOINTS.REPORTS.INSPECTOR_PRODUCTIVITY,
      { params },
    )
    return res.data.data
  },

  getResponseTime: async (params: ReportParams): Promise<ResponseTimeData> => {
    const res = await apiClient.get<{ data: ResponseTimeData }>(
      ENDPOINTS.REPORTS.RESPONSE_TIME,
      { params },
    )
    return res.data.data
  },

  getFollowUpCompletion: async (params: ReportParams): Promise<FollowUpData> => {
    const res = await apiClient.get<{ data: FollowUpData }>(
      ENDPOINTS.REPORTS.FOLLOW_UP_COMPLETION,
      { params },
    )
    return res.data.data
  },
}

// ── Workers analytics ─────────────────────────────────────────────────────────

export interface WorkerAnalyticsItem {
  id:           string
  fullName:     string
  jobs:         number
  dayJobs:      number
  nightJobs:    number
  lastActivity: string | null   // YYYY-MM-DD or null
}

export const workersAnalyticsService = {
  getAll: async (): Promise<WorkerAnalyticsItem[]> => {
    const res = await apiClient.get<{ data: WorkerAnalyticsItem[] }>(
      ENDPOINTS.REPORTS.WORKERS_ANALYTICS,
    )
    return res.data.data
  },
}
