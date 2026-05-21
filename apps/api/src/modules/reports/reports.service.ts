// =============================================================================
// Reports Service — apps/api/src/modules/reports/reports.service.ts
//
// Phase 1:
//   getKpis()                  → 6 KPI metrics + % change vs previous period
//   getComplaintsByStatus()    → snapshot grouped by status
//   getInspectorProductivity() → per-inspector stats
//
// Phase 2A:
//   getResponseTime()          → response/resolution trend + SLA breach by severity
//   getFollowUpCompletion()    → follow-up summary + per-inspector breakdown
//
// All queries use Prisma.sql tagged templates with Prisma.join for dynamic
// WHERE clauses. Counts cast to int4, rates/averages to float8.
// =============================================================================

import { db }     from '../../lib/prisma'
import { Prisma } from '@prisma/client'
import type { ReportFilters } from './reports.schema'

// ── Helpers ───────────────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000

function toDateStr(d: Date): string {
  return d.toISOString().split('T')[0]
}

function pctChange(current: number, prev: number): number | null {
  if (prev === 0) return null
  return Math.round(((current - prev) / prev) * 1000) / 10  // 1 decimal
}

/**
 * Build a list of Prisma.Sql conditions from ReportFilters.
 * Targets table alias `c` (complaints) and `addr` (addresses, already LEFT JOINed).
 */
function buildConditions(filters: ReportFilters): Prisma.Sql[] {
  const { start, end, districtId, unitId, pestTypeId, inspectorId, severity } = filters

  const startTs = new Date(start + 'T00:00:00Z')
  const endTs   = new Date(end   + 'T23:59:59.999Z')

  const conditions: Prisma.Sql[] = [
    Prisma.sql`c.received_at >= ${startTs}`,
    Prisma.sql`c.received_at <= ${endTs}`,
  ]

  if (districtId)  conditions.push(Prisma.sql`addr.district_id = ${districtId}::uuid`)
  if (unitId)      conditions.push(Prisma.sql`c.unit_id = ${unitId}::uuid`)
  if (pestTypeId)  conditions.push(Prisma.sql`c.pest_type_id = ${pestTypeId}::uuid`)
  if (inspectorId) conditions.push(Prisma.sql`c.assigned_to = ${inspectorId}::uuid`)

  if (severity) {
    const severities = severity.split(',').map(s => s.trim().toUpperCase())
    conditions.push(
      Prisma.sql`c.severity = ANY(ARRAY[${Prisma.join(
        severities.map(s => Prisma.sql`${s}::severity_level`),
        ','
      )}])`
    )
  }

  return conditions
}

// ── KPI raw row ───────────────────────────────────────────────────────────────

interface KpiRaw {
  total:            number
  resolved:         number
  resolution_rate:  number | null
  avg_response_h:   number | null
  avg_resolution_h: number | null
  backlog:          number
}

async function runKpiQuery(conditions: Prisma.Sql[]): Promise<KpiRaw> {
  const where = Prisma.join(conditions, ' AND ')
  const rows = await db.$queryRaw<KpiRaw[]>`
    SELECT
      COUNT(*)::int4                                                              AS total,
      COUNT(*) FILTER (WHERE c.status IN ('RESOLVED','CLOSED'))::int4            AS resolved,
      ROUND(
        COUNT(*) FILTER (WHERE c.status IN ('RESOLVED','CLOSED'))::numeric
        / NULLIF(COUNT(*) FILTER (WHERE c.status <> 'CANCELLED'), 0) * 100,
        1
      )::float8                                                                   AS resolution_rate,
      ROUND(
        AVG(EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0)
        FILTER (WHERE c.assigned_at IS NOT NULL),
        1
      )::float8                                                                   AS avg_response_h,
      ROUND(
        AVG(
          EXTRACT(EPOCH FROM
            (COALESCE(c.resolved_at, c.closed_at) - c.received_at)
          ) / 3600.0
        ) FILTER (WHERE c.status IN ('RESOLVED','CLOSED')),
        1
      )::float8                                                                   AS avg_resolution_h,
      COUNT(*) FILTER (
        WHERE c.status IN ('NEW','ASSIGNED','PENDING_FOLLOW_UP','POSTPONED')
      )::int4                                                                     AS backlog
    FROM complaints c
    LEFT JOIN addresses addr ON addr.id = c.address_id
    WHERE ${where}
  `
  return rows[0]
}


// =============================================================================
// getKpis()
// =============================================================================

export interface KpisResult {
  current: {
    total:           number
    resolved:        number
    resolutionRate:  number | null
    avgResponseH:    number | null
    avgResolutionH:  number | null
    backlog:         number
  }
  changes: {
    total:          number | null
    resolutionRate: number | null
    avgResponseH:   number | null
    avgResolutionH: number | null
    backlog:        number | null
  }
  period:     { start: string; end: string }
  prevPeriod: { start: string; end: string }
}

export async function getKpis(filters: ReportFilters): Promise<KpisResult> {
  const { start, end } = filters

  // ── Previous period: same length, immediately before start ────────────────
  const startMs  = new Date(start + 'T00:00:00Z').getTime()
  const endMs    = new Date(end   + 'T00:00:00Z').getTime()
  const duration = endMs - startMs + DAY_MS
  const prevEnd   = toDateStr(new Date(startMs - DAY_MS))
  const prevStart = toDateStr(new Date(startMs - duration))

  // ── Run current and previous period queries in parallel ───────────────────
  const [curr, prev] = await Promise.all([
    runKpiQuery(buildConditions(filters)),
    runKpiQuery(buildConditions({ ...filters, start: prevStart, end: prevEnd })),
  ])

  return {
    current: {
      total:          curr.total,
      resolved:       curr.resolved,
      resolutionRate: curr.resolution_rate,
      avgResponseH:   curr.avg_response_h,
      avgResolutionH: curr.avg_resolution_h,
      backlog:        curr.backlog,
    },
    changes: {
      total:          pctChange(curr.total,   prev.total),
      resolutionRate: pctChange(curr.resolution_rate  ?? 0, prev.resolution_rate  ?? 0),
      avgResponseH:   curr.avg_response_h  != null && prev.avg_response_h  != null
                        ? pctChange(curr.avg_response_h,  prev.avg_response_h)  : null,
      avgResolutionH: curr.avg_resolution_h != null && prev.avg_resolution_h != null
                        ? pctChange(curr.avg_resolution_h, prev.avg_resolution_h) : null,
      backlog:        pctChange(curr.backlog, prev.backlog),
    },
    period:     { start, end },
    prevPeriod: { start: prevStart, end: prevEnd },
  }
}


// =============================================================================
// getComplaintsByStatus()
// =============================================================================

export interface StatusSnapshotItem {
  status:     string
  count:      number
  percentage: number
}

export interface ComplaintsByStatusResult {
  data:   StatusSnapshotItem[]
  total:  number
  period: { start: string; end: string }
}

interface StatusRaw {
  status:     string
  count:      number
  percentage: number
}

export async function getComplaintsByStatus(
  filters: ReportFilters,
): Promise<ComplaintsByStatusResult> {
  const where = Prisma.join(buildConditions(filters), ' AND ')

  const rows = await db.$queryRaw<StatusRaw[]>`
    SELECT
      c.status::text                                             AS status,
      COUNT(*)::int4                                            AS count,
      ROUND(COUNT(*)::numeric / NULLIF(SUM(COUNT(*)) OVER (), 0) * 100, 1)::float8
                                                                AS percentage
    FROM complaints c
    LEFT JOIN addresses addr ON addr.id = c.address_id
    WHERE ${where}
    GROUP BY c.status
    ORDER BY count DESC
  `

  const total = rows.reduce((acc, r) => acc + r.count, 0)

  return {
    data:   rows,
    total,
    period: { start: filters.start, end: filters.end },
  }
}


// =============================================================================
// getInspectorProductivity()
// =============================================================================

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

export interface InspectorProductivityResult {
  data:   InspectorProductivityItem[]
  period: { start: string; end: string }
}

interface InspectorRaw {
  id:             string
  full_name:      string
  employee_id:    string | null
  assigned_count: number
  resolved_count: number
  report_count:   number
  avg_response_h: number | null
  resolution_rate:number | null
}

export async function getInspectorProductivity(
  filters: ReportFilters,
): Promise<InspectorProductivityResult> {
  const { start, end, inspectorId } = filters

  // Complaint conditions (applied to c / addr aliases inside the CTE)
  const complaintConds = buildConditions(filters)
  const complaintWhere = Prisma.join(complaintConds, ' AND ')

  // Field-report date window — uses visit_date, not received_at
  const frStartDate = new Date(start + 'T00:00:00Z')
  const frEndDate   = new Date(end   + 'T23:59:59.999Z')

  // Optional inspector filter for the final JOIN on users
  const inspectorFilter = inspectorId
    ? Prisma.sql`AND u.id = ${inspectorId}::uuid`
    : Prisma.sql``

  const rows = await db.$queryRaw<InspectorRaw[]>`
    WITH complaint_stats AS (
      SELECT
        c.assigned_to                                                  AS inspector_id,
        COUNT(*)::int4                                                 AS assigned_count,
        COUNT(*) FILTER (WHERE c.status IN ('RESOLVED','CLOSED'))::int4
                                                                       AS resolved_count,
        ROUND(
          AVG(EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0)
          FILTER (WHERE c.assigned_at IS NOT NULL),
          1
        )::float8                                                      AS avg_response_h
      FROM complaints c
      LEFT JOIN addresses addr ON addr.id = c.address_id
      WHERE c.assigned_to IS NOT NULL
        AND ${complaintWhere}
      GROUP BY c.assigned_to
    ),
    field_report_stats AS (
      SELECT
        fr.inspector_id,
        COUNT(*)::int4  AS report_count
      FROM field_reports fr
      WHERE fr.visit_date >= ${frStartDate}::date
        AND fr.visit_date <= ${frEndDate}::date
      GROUP BY fr.inspector_id
    )
    SELECT
      u.id,
      u.full_name,
      u.employee_id,
      COALESCE(cs.assigned_count, 0)                                  AS assigned_count,
      COALESCE(cs.resolved_count, 0)                                  AS resolved_count,
      COALESCE(frs.report_count,  0)                                  AS report_count,
      cs.avg_response_h,
      ROUND(
        COALESCE(cs.resolved_count, 0)::numeric
        / NULLIF(COALESCE(cs.assigned_count, 0), 0) * 100,
        1
      )::float8                                                       AS resolution_rate
    FROM users u
    LEFT JOIN complaint_stats     cs  ON cs.inspector_id  = u.id
    LEFT JOIN field_report_stats  frs ON frs.inspector_id = u.id
    WHERE u.role = 'INSPECTOR'
      AND u.is_active = TRUE
      AND (COALESCE(cs.assigned_count, 0) > 0 OR COALESCE(frs.report_count, 0) > 0)
      ${inspectorFilter}
    ORDER BY COALESCE(cs.resolved_count, 0) DESC, u.full_name
  `

  return {
    data: rows.map(r => ({
      id:             r.id,
      fullName:       r.full_name,
      employeeId:     r.employee_id,
      assignedCount:  r.assigned_count,
      resolvedCount:  r.resolved_count,
      reportCount:    r.report_count,
      avgResponseH:   r.avg_response_h,
      resolutionRate: r.resolution_rate,
    })),
    period: { start, end },
  }
}


// =============================================================================
// getResponseTime()
// =============================================================================
//
// Returns three datasets for the Response Time tab:
//
//   trend     — time-bucketed avg response + resolution time
//               bucket = day (≤30d) | week (≤90d) | month (>90d)
//
//   slaBreach — per-severity breach counts and breach rate
//               SLA thresholds (response time):
//                 CRITICAL → 4 h   HIGH → 24 h
//                 MEDIUM   → 72 h  LOW  → 168 h
//               Excludes CANCELLED and unassigned complaints from breach calc.
//
//   bucket    — 'day' | 'week' | 'month' (so the UI can format X-axis labels)
// =============================================================================

export interface TrendPoint {
  period:         string          // YYYY-MM-DD (start of bucket)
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

export interface ResponseTimeResult {
  trend:     TrendPoint[]
  slaBreach: SlaBreach[]
  bucket:    'day' | 'week' | 'month'
  period:    { start: string; end: string }
}

interface TrendRaw {
  period:           string
  avg_response_h:   number | null
  avg_resolution_h: number | null
  total:            number
}

interface SlaBreachRaw {
  severity:    string
  total:       number
  breached:    number
  breach_rate: number | null
}

export async function getResponseTime(
  filters: ReportFilters,
): Promise<ResponseTimeResult> {
  const { start, end } = filters

  // ── Choose bucket granularity from range length ───────────────────────────
  const days   = (new Date(end + 'T00:00:00Z').getTime() - new Date(start + 'T00:00:00Z').getTime()) / DAY_MS
  const bucket: 'day' | 'week' | 'month' = days <= 30 ? 'day' : days <= 90 ? 'week' : 'month'

  const conditions    = buildConditions(filters)
  const notCancelled  = Prisma.sql`c.status <> 'CANCELLED'`
  const trendWhere    = Prisma.join([...conditions, notCancelled], ' AND ')
  const slaWhere      = trendWhere   // same exclusion set

  // bucket is always 'day'|'week'|'month' — safe for Prisma.raw (no user input)
  const truncExpr = Prisma.raw(`DATE_TRUNC('${bucket}', c.received_at)`)

  // ── Trend query ───────────────────────────────────────────────────────────
  const trendRows = await db.$queryRaw<TrendRaw[]>`
    SELECT
      ${truncExpr}::date::text                                            AS period,
      ROUND(
        AVG(EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0)
        FILTER (WHERE c.assigned_at IS NOT NULL),
        1
      )::float8                                                           AS avg_response_h,
      ROUND(
        AVG(
          EXTRACT(EPOCH FROM
            (COALESCE(c.resolved_at, c.closed_at) - c.received_at)) / 3600.0
        ) FILTER (WHERE c.status IN ('RESOLVED','CLOSED')),
        1
      )::float8                                                           AS avg_resolution_h,
      COUNT(*)::int4                                                      AS total
    FROM complaints c
    LEFT JOIN addresses addr ON addr.id = c.address_id
    WHERE ${trendWhere}
    GROUP BY ${truncExpr}
    ORDER BY 1
  `

  // ── SLA breach by severity ────────────────────────────────────────────────
  // Response-time SLA thresholds (hours): CRITICAL=4, HIGH=24, MEDIUM=72, LOW=168
  const slaRows = await db.$queryRaw<SlaBreachRaw[]>`
    SELECT
      c.severity::text                                                    AS severity,
      COUNT(*)::int4                                                      AS total,
      COUNT(*) FILTER (WHERE
        c.assigned_at IS NOT NULL AND (
          (c.severity::text = 'CRITICAL' AND
            EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 4)   OR
          (c.severity::text = 'HIGH'     AND
            EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 24)  OR
          (c.severity::text = 'MEDIUM'   AND
            EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 72)  OR
          (c.severity::text = 'LOW'      AND
            EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 168)
        )
      )::int4                                                             AS breached,
      ROUND(
        COUNT(*) FILTER (WHERE
          c.assigned_at IS NOT NULL AND (
            (c.severity::text = 'CRITICAL' AND
              EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 4)   OR
            (c.severity::text = 'HIGH'     AND
              EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 24)  OR
            (c.severity::text = 'MEDIUM'   AND
              EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 72)  OR
            (c.severity::text = 'LOW'      AND
              EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) / 3600.0 > 168)
          )
        )::numeric / NULLIF(COUNT(*), 0) * 100,
        1
      )::float8                                                           AS breach_rate
    FROM complaints c
    LEFT JOIN addresses addr ON addr.id = c.address_id
    WHERE ${slaWhere}
    GROUP BY c.severity
    ORDER BY
      CASE c.severity::text
        WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2
        WHEN 'MEDIUM'   THEN 3 WHEN 'LOW'  THEN 4
        ELSE 5
      END
  `

  return {
    trend: trendRows.map(r => ({
      period:         r.period,
      avgResponseH:   r.avg_response_h,
      avgResolutionH: r.avg_resolution_h,
      total:          r.total,
    })),
    slaBreach: slaRows.map(r => ({
      severity:   r.severity,
      total:      r.total,
      breached:   r.breached,
      breachRate: r.breach_rate,
    })),
    bucket,
    period: { start, end },
  }
}


// =============================================================================
// getFollowUpCompletion()
// =============================================================================
//
// Filters follow-ups by due_date falling within the period.
// Joins through field_reports → complaints for optional complaint-level filters.
//
// Statuses:
//   on_time  — completed_at IS NOT NULL AND completed_at::date ≤ due_date
//   late     — completed_at IS NOT NULL AND completed_at::date > due_date
//   pending  — completed_at IS NULL     AND due_date ≥ CURRENT_DATE
//   overdue  — completed_at IS NULL     AND due_date < CURRENT_DATE
// =============================================================================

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
  completionRate: number | null  // (on_time + late) / total * 100
  onTimeRate:     number | null  // on_time / (on_time + late) * 100
}

export interface FollowUpResult {
  summary:     FollowUpSummaryItem[]
  byInspector: FollowUpInspectorRow[]
  period:      { start: string; end: string }
}

interface FollowUpSummaryRaw {
  on_time:  number
  late:     number
  pending:  number
  overdue:  number
  total:    number
}

interface FollowUpInspectorRaw {
  id:          string
  full_name:   string
  employee_id: string | null
  on_time:     number
  late:        number
  pending:     number
  overdue:     number
  total:       number
}

export async function getFollowUpCompletion(
  filters: ReportFilters,
): Promise<FollowUpResult> {
  const { start, end, districtId, unitId, pestTypeId, inspectorId, severity } = filters

  const startDate = new Date(start + 'T00:00:00Z')
  const endDate   = new Date(end   + 'T23:59:59.999Z')

  // ── Optional complaint-level conditions (complaint join already present) ──
  const extraConds: Prisma.Sql[] = []
  if (districtId)  extraConds.push(Prisma.sql`addr.district_id = ${districtId}::uuid`)
  if (unitId)      extraConds.push(Prisma.sql`c.unit_id = ${unitId}::uuid`)
  if (pestTypeId)  extraConds.push(Prisma.sql`c.pest_type_id = ${pestTypeId}::uuid`)
  if (inspectorId) extraConds.push(Prisma.sql`fr.inspector_id = ${inspectorId}::uuid`)
  if (severity) {
    const severities = severity.split(',').map(s => s.trim().toUpperCase())
    extraConds.push(
      Prisma.sql`c.severity = ANY(ARRAY[${Prisma.join(
        severities.map(s => Prisma.sql`${s}::severity_level`), ','
      )}])`
    )
  }

  const baseWhere: Prisma.Sql[] = [
    Prisma.sql`fu.due_date >= ${startDate}::date`,
    Prisma.sql`fu.due_date <= ${endDate}::date`,
    ...extraConds,
  ]
  const where = Prisma.join(baseWhere, ' AND ')

  // ── Summary (single row) ─────────────────────────────────────────────────
  const [summaryRow] = await db.$queryRaw<FollowUpSummaryRaw[]>`
    SELECT
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NOT NULL
          AND fu.completed_at::date <= fu.due_date
      )::int4                                                   AS on_time,
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NOT NULL
          AND fu.completed_at::date > fu.due_date
      )::int4                                                   AS late,
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NULL
          AND fu.due_date >= CURRENT_DATE
      )::int4                                                   AS pending,
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NULL
          AND fu.due_date < CURRENT_DATE
      )::int4                                                   AS overdue,
      COUNT(*)::int4                                            AS total
    FROM follow_ups fu
    JOIN field_reports fr ON fr.id  = fu.field_report_id
    JOIN complaints     c  ON c.id  = fu.parent_complaint_id
    LEFT JOIN addresses addr ON addr.id = c.address_id
    WHERE ${where}
  `

  const total = summaryRow.total
  const pct   = (n: number) =>
    total > 0 ? Number((n / total * 100).toFixed(1)) : 0

  const summary: FollowUpSummaryItem[] = [
    { status: 'on_time', count: summaryRow.on_time,  percentage: pct(summaryRow.on_time)  },
    { status: 'late',    count: summaryRow.late,     percentage: pct(summaryRow.late)     },
    { status: 'pending', count: summaryRow.pending,  percentage: pct(summaryRow.pending)  },
    { status: 'overdue', count: summaryRow.overdue,  percentage: pct(summaryRow.overdue)  },
  ]

  // ── By inspector ─────────────────────────────────────────────────────────
  const inspRows = await db.$queryRaw<FollowUpInspectorRaw[]>`
    SELECT
      u.id,
      u.full_name,
      u.employee_id,
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NOT NULL
          AND fu.completed_at::date <= fu.due_date
      )::int4                                                   AS on_time,
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NOT NULL
          AND fu.completed_at::date > fu.due_date
      )::int4                                                   AS late,
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NULL
          AND fu.due_date >= CURRENT_DATE
      )::int4                                                   AS pending,
      COUNT(*) FILTER (
        WHERE fu.completed_at IS NULL
          AND fu.due_date < CURRENT_DATE
      )::int4                                                   AS overdue,
      COUNT(*)::int4                                            AS total
    FROM users u
    JOIN field_reports fr ON fr.inspector_id = u.id
    JOIN follow_ups    fu ON fu.field_report_id = fr.id
    JOIN complaints    c  ON c.id = fu.parent_complaint_id
    LEFT JOIN addresses addr ON addr.id = c.address_id
    WHERE ${where}
      AND u.role = 'INSPECTOR'
    GROUP BY u.id, u.full_name, u.employee_id
    ORDER BY total DESC, u.full_name
  `

  return {
    summary,
    byInspector: inspRows.map(r => {
      const completed = r.on_time + r.late
      return {
        id:             r.id,
        fullName:       r.full_name,
        employeeId:     r.employee_id,
        onTime:         r.on_time,
        late:           r.late,
        pending:        r.pending,
        overdue:        r.overdue,
        total:          r.total,
        completionRate: r.total    > 0 ? Number((completed / r.total    * 100).toFixed(1)) : null,
        onTimeRate:     completed  > 0 ? Number((r.on_time  / completed * 100).toFixed(1)) : null,
      }
    }),
    period: { start, end },
  }
}


// =============================================================================
// getWorkersAnalytics()
//
// Returns every worker with their all-time field-report count and the date of
// their most recent submission. No date filter — intended as a leaderboard.
// =============================================================================

export interface WorkerAnalyticsItem {
  id:           string
  fullName:     string
  jobs:         number
  dayJobs:      number
  nightJobs:    number
  lastActivity: string | null   // YYYY-MM-DD or null
}

export async function getWorkersAnalytics(from?: string, to?: string): Promise<WorkerAnalyticsItem[]> {
  const dateConds: Prisma.Sql[] = []
  if (from) dateConds.push(Prisma.sql`fr.submitted_at >= ${new Date(from + 'T00:00:00Z')}`)
  if (to)   dateConds.push(Prisma.sql`fr.submitted_at <= ${new Date(to   + 'T23:59:59.999Z')}`)
  const dateFilter = dateConds.length > 0
    ? Prisma.sql`AND ${Prisma.join(dateConds, ' AND ')}`
    : Prisma.sql``

  const rows = await db.$queryRaw<Array<{
    id:            string
    full_name:     string
    jobs:          number
    day_jobs:      number
    night_jobs:    number
    last_activity: Date | null
  }>>`
    SELECT
      w.id,
      w.full_name,
      COUNT(frw."A")::int4                                         AS jobs,
      COUNT(frw."A") FILTER (WHERE fr.work_period = 'DAY')::int4  AS day_jobs,
      COUNT(frw."A") FILTER (WHERE fr.work_period = 'NIGHT')::int4 AS night_jobs,
      MAX(fr.submitted_at)                                          AS last_activity
    FROM workers w
    LEFT JOIN "_FieldReportWorkers" frw ON frw."B" = w.id
    LEFT JOIN field_reports fr          ON fr.id   = frw."A" ${dateFilter}
    GROUP BY w.id, w.full_name
    ORDER BY jobs DESC, w.full_name
  `

  return rows.map(r => ({
    id:           r.id,
    fullName:     r.full_name,
    jobs:         r.jobs,
    dayJobs:      r.day_jobs,
    nightJobs:    r.night_jobs,
    lastActivity: r.last_activity
      ? r.last_activity.toISOString().split('T')[0]
      : null,
  }))
}


// =============================================================================
// getWorkerDetails()
//
// Drill-down for a single worker: every field report they were assigned to,
// enriched with complaint + pest type + location data.
// One row per field report (a worker can have multiple reports per complaint).
// =============================================================================

export interface WorkerDetailItem {
  complaintId:     string
  complaintNumber: string
  pestType:        string
  location:        string
  status:          string
  visitDate:       string   // YYYY-MM-DD
  workPeriod:      string | null
  executedAt:      string | null  // ISO timestamp
}

export async function getWorkerDetails(workerId: string, from?: string, to?: string): Promise<WorkerDetailItem[]> {
  const dateConds: Prisma.Sql[] = []
  if (from) dateConds.push(Prisma.sql`fr.visit_date >= ${from}::date`)
  if (to)   dateConds.push(Prisma.sql`fr.visit_date <= ${to}::date`)
  const dateFilter = dateConds.length > 0
    ? Prisma.sql`AND ${Prisma.join(dateConds, ' AND ')}`
    : Prisma.sql``

  const rows = await db.$queryRaw<Array<{
    complaint_id:     string
    complaint_number: string
    pest_type:        string
    location:         string
    status:           string
    visit_date:       Date
    work_period:      string | null
    executed_at:      Date | null
  }>>`
    SELECT
      c.id                                                              AS complaint_id,
      c.complaint_number,
      pt.name                                                           AS pest_type,
      COALESCE(
        addr.street_address || ', ' || d.name,
        addr.street_address,
        'N/A'
      )                                                                 AS location,
      c.status::text                                                    AS status,
      fr.visit_date,
      fr.work_period::text                                              AS work_period,
      fr.executed_at
    FROM "_FieldReportWorkers" frw
    JOIN field_reports fr  ON fr.id  = frw."A"
    JOIN complaints    c   ON c.id   = fr.complaint_id
    JOIN pest_types    pt  ON pt.id  = c.pest_type_id
    LEFT JOIN addresses addr ON addr.id = c.address_id
    LEFT JOIN districts d    ON d.id   = addr.district_id
    WHERE frw."B" = ${workerId}::uuid ${dateFilter}
    ORDER BY fr.visit_date DESC
  `

  return rows.map(r => ({
    complaintId:     r.complaint_id,
    complaintNumber: r.complaint_number,
    pestType:        r.pest_type,
    location:        r.location,
    status:          r.status,
    visitDate:       r.visit_date.toISOString().split('T')[0],
    workPeriod:      r.work_period ?? null,
    executedAt:      r.executed_at ? r.executed_at.toISOString() : null,
  }))
}


// =============================================================================
// getWorkersInspectorsMatrix()
//
// Aggregates field-report collaborations between workers and inspectors.
// One row per (worker, inspector) pair — how many reports they shared and
// when their most recent collaboration was.
// =============================================================================

export interface WorkersInspectorsMatrixItem {
  workerId:      string
  workerName:    string
  inspectorId:   string
  inspectorName: string
  jobs:          number
  lastActivity:  string | null   // YYYY-MM-DD
}

export async function getWorkersInspectorsMatrix(from?: string, to?: string): Promise<WorkersInspectorsMatrixItem[]> {
  const dateConds: Prisma.Sql[] = []
  if (from) dateConds.push(Prisma.sql`fr.submitted_at >= ${new Date(from + 'T00:00:00Z')}`)
  if (to)   dateConds.push(Prisma.sql`fr.submitted_at <= ${new Date(to   + 'T23:59:59.999Z')}`)
  const dateWhere = dateConds.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(dateConds, ' AND ')}`
    : Prisma.sql``

  const rows = await db.$queryRaw<Array<{
    worker_id:      string
    worker_name:    string
    inspector_id:   string
    inspector_name: string
    jobs:           number
    last_activity:  Date | null
  }>>`
    SELECT
      w.id              AS worker_id,
      w.full_name       AS worker_name,
      u.id              AS inspector_id,
      u.full_name       AS inspector_name,
      COUNT(*)::int4    AS jobs,
      MAX(fr.submitted_at) AS last_activity
    FROM "_FieldReportWorkers" frw
    JOIN workers       w  ON w.id  = frw."B"
    JOIN field_reports fr ON fr.id = frw."A"
    JOIN users         u  ON u.id  = fr.inspector_id
    ${dateWhere}
    GROUP BY w.id, w.full_name, u.id, u.full_name
    ORDER BY jobs DESC, w.full_name, u.full_name
  `

  return rows.map(r => ({
    workerId:      r.worker_id,
    workerName:    r.worker_name,
    inspectorId:   r.inspector_id,
    inspectorName: r.inspector_name,
    jobs:          r.jobs,
    lastActivity:  r.last_activity
      ? r.last_activity.toISOString().split('T')[0]
      : null,
  }))
}


// =============================================================================
// getWorkPeriodStats()
//
// All-time Day vs Night breakdown across all field reports.
// Used by the Dashboard to visualise shift distribution.
// =============================================================================

export interface WorkPeriodStats {
  day:             number
  night:           number
  total:           number
  hasData:         boolean
  dayPercentage:   number
  nightPercentage: number
}

export async function getWorkPeriodStats(): Promise<WorkPeriodStats> {
  // No ::int4 casts — @prisma/adapter-pg returns COUNT(*) as BigInt (19n).
  // JSON.stringify(BigInt) throws, so we explicitly convert with Number()
  // which handles both bigint 19n and number 19 safely.
  const rows = await db.$queryRaw<Array<{
    day_count:   unknown
    night_count: unknown
    total:       unknown
  }>>`
    SELECT
      COUNT(*) FILTER (WHERE work_period = 'DAY')   AS day_count,
      COUNT(*) FILTER (WHERE work_period = 'NIGHT') AS night_count,
      COUNT(*)                                      AS total
    FROM field_reports
  `

  const row       = rows[0] ?? { day_count: 0, night_count: 0, total: 0 }
  const day       = Number(row.day_count)
  const night     = Number(row.night_count)
  const total     = Number(row.total)
  const labeled   = day + night   // records that have a work_period value

  return {
    day,
    night,
    total,
    hasData:         labeled > 0,
    dayPercentage:   labeled > 0 ? Math.round((day   / labeled) * 1000) / 10 : 0,
    nightPercentage: labeled > 0 ? Math.round((night / labeled) * 1000) / 10 : 0,
  }
}
