// =============================================================================
// Reports Page — apps/web/src/pages/reports/ReportsPage.tsx
//
// Tabs:
//   Overview      — KPI cards + status donut + inspector table  (Phase 1)
//   Response Time — trend line + SLA breach bar chart           (Phase 2A)
//   Follow-ups    — completion donut + per-inspector table      (Phase 2A)
// =============================================================================

import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ResponsiveContainer,
  PieChart, Pie, Cell, Tooltip,
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  BarChart, Bar,
} from 'recharts'
import {
  TrendingUp, TrendingDown, Minus,
  ClipboardList, CheckCircle2, Clock, Timer, AlertCircle, BarChart2,
  ChevronUp, ChevronDown,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader/PageHeader'
import {
  useKpis,
  useComplaintsByStatus,
  useInspectorProductivity,
  useResponseTime,
  useFollowUpCompletion,
  usePestTypeAggregation,
} from '@/features/reports/hooks/useReports'
import { useWorkersAnalytics } from '@/features/reports/hooks/useWorkersAnalytics'
import { useWorkerDetails, type WorkerDetailItem } from '@/features/reports/hooks/useWorkerDetails'
import { useWorkersInspectors, type WorkersInspectorsMatrixItem } from '@/features/reports/hooks/useWorkersInspectors'
import { useNavigate } from 'react-router-dom'
import { complaintDetailPath } from '@/constants/routes'
import { X } from 'lucide-react'
import type {
  ReportParams,
  InspectorProductivityItem,
  FollowUpInspectorRow,
} from '@/features/reports/services/reports.service'

// ── Date helpers ──────────────────────────────────────────────────────────────

function toDateStr(d: Date) { return d.toISOString().split('T')[0] }
function today()            { return toDateStr(new Date()) }
function daysAgo(n: number) {
  const d = new Date(); d.setDate(d.getDate() - n); return toDateStr(d)
}

interface Preset { label: string; start: string; end: string }
function getPresets(): Preset[] {
  const t = today()
  return [
    { label: 'Today',     start: t,           end: t },
    { label: 'Last 7 d',  start: daysAgo(6),  end: t },
    { label: 'Last 30 d', start: daysAgo(29), end: t },
    { label: 'Last 90 d', start: daysAgo(89), end: t },
    { label: 'This year', start: `${new Date().getFullYear()}-01-01`, end: t },
  ]
}

// ── Shared colour maps ────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  NEW: '#3b82f6', ASSIGNED: '#8b5cf6', PENDING_FOLLOW_UP: '#f59e0b',
  RESOLVED: '#10b981', CLOSED: '#6b7280', POSTPONED: '#f97316', CANCELLED: '#ef4444',
}
const STATUS_LABELS: Record<string, string> = {
  NEW: 'New', ASSIGNED: 'Assigned', PENDING_FOLLOW_UP: 'Pending Follow-Up',
  RESOLVED: 'Resolved', CLOSED: 'Closed', POSTPONED: 'Postponed', CANCELLED: 'Cancelled',
}
const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444', HIGH: '#f97316', MEDIUM: '#f59e0b', LOW: '#10b981',
}
const FOLLOWUP_COLORS: Record<string, string> = {
  on_time: '#10b981', late: '#f59e0b', pending: '#3b82f6', overdue: '#ef4444',
}
const FOLLOWUP_LABELS: Record<string, string> = {
  on_time: 'On Time', late: 'Late', pending: 'Pending', overdue: 'Overdue',
}

// ── Shared sub-components ─────────────────────────────────────────────────────

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-48 flex-col items-center justify-center gap-2 text-gray-400">
      <BarChart2 size={32} strokeWidth={1.5} />
      <p className="text-sm">{label}</p>
    </div>
  )
}

// ── KPI card ──────────────────────────────────────────────────────────────────

function KpiCard({
  label, value, unit, change, icon: Icon, iconBg, iconFg, loading,
}: {
  label: string; value: string | number; unit?: string; change?: number | null
  icon: React.ElementType; iconBg: string; iconFg: string; loading: boolean
}) {
  const { t } = useTranslation()
  const changeColor = change == null ? 'text-gray-400' : change > 0 ? 'text-emerald-600' : change < 0 ? 'text-red-500' : 'text-gray-400'
  const ChangeIcon  = change == null ? Minus : change > 0 ? TrendingUp : change < 0 ? TrendingDown : Minus
  return (
    <div
      className="rounded-xl border bg-white p-5"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--phc-text-muted)' }}>{label}</p>
          {loading
            ? <div className="mt-2 h-8 w-24 animate-pulse rounded bg-gray-100" />
            : <p className="mt-1 text-3xl font-bold text-gray-900 tabular-nums">
                {value}{unit && <span className="ml-1 text-base font-medium text-gray-400">{unit}</span>}
              </p>
          }
          {!loading && change != null && (
            <div className={`mt-1.5 flex items-center gap-1 text-xs font-medium ${changeColor}`}>
              <ChangeIcon size={12} /><span>{Math.abs(change)}{t('reports.vsPrevPeriod')}</span>
            </div>
          )}
          {!loading && change == null && <p className="mt-1.5 text-xs text-gray-400">{t('reports.noPreviousData')}</p>}
        </div>
        <div className={`rounded-lg p-2.5 ${iconBg}`}><Icon size={20} className={iconFg} /></div>
      </div>
    </div>
  )
}

// ── Status donut ──────────────────────────────────────────────────────────────

function StatusDonut({
  data, total, loading,
}: { data: Array<{ status: string; count: number; percentage: number }>; total: number; loading: boolean }) {
  const { t } = useTranslation()
  const cd = data.map(d => ({
    name: STATUS_LABELS[d.status] ?? d.status,
    value: d.count, pct: d.percentage,
    fill: STATUS_COLORS[d.status] ?? '#94a3b8',
  }))
  return (
    <div
      className="rounded-xl border bg-white p-5"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.complaintsStatus')}</h3>
      <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>{t('reports.complaintsStatusSub')}</p>
      {loading
        ? <div className="mt-6 flex items-center justify-center"><div className="h-52 w-52 animate-pulse rounded-full bg-gray-100" /></div>
        : data.length === 0 ? <EmptyChart label={t('reports.noDataPeriod')} />
        : (
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="h-52 w-full shrink-0 sm:w-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={cd} cx="50%" cy="50%" innerRadius="58%" outerRadius="80%" paddingAngle={2} dataKey="value" nameKey="name">
                    {cd.map(e => <Cell key={e.name} fill={e.fill} />)}
                  </Pie>
                  <Tooltip formatter={(v: number, n: string) => [`${v} (${cd.find(d => d.name === n)?.pct ?? 0}%)`, n]} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 space-y-1.5">
              <p className="mb-2 text-xs text-gray-400">{t('common.total')} <span className="font-semibold text-gray-700">{total.toLocaleString()}</span></p>
              {cd.map(d => (
                <div key={d.name} className="flex items-center gap-2 text-xs">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.fill }} />
                  <span className="flex-1 truncate text-gray-600">{d.name}</span>
                  <span className="font-semibold text-gray-800 tabular-nums">{d.value}</span>
                  <span className="w-10 text-right text-gray-400 tabular-nums">{d.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        )
      }
    </div>
  )
}

// ── Inspector productivity table ──────────────────────────────────────────────

type ProdSortKey = 'fullName' | 'assignedCount' | 'resolvedCount' | 'reportCount' | 'avgResponseH' | 'resolutionRate'

function InspectorTable({ data, loading }: { data: InspectorProductivityItem[]; loading: boolean }) {
  const { t } = useTranslation()
  const [sortKey, setSortKey] = useState<ProdSortKey>('resolvedCount')
  const [sortAsc, setSortAsc] = useState(false)
  function handleSort(k: ProdSortKey) { if (sortKey === k) setSortAsc(p => !p); else { setSortKey(k); setSortAsc(false) } }
  const sorted = useMemo(() => [...data].sort((a, b) => {
    const va = a[sortKey] ?? (sortKey === 'fullName' ? '' : -Infinity)
    const vb = b[sortKey] ?? (sortKey === 'fullName' ? '' : -Infinity)
    return sortAsc ? (va < vb ? -1 : va > vb ? 1 : 0) : (va > vb ? -1 : va < vb ? 1 : 0)
  }), [data, sortKey, sortAsc])
  function SortIcon({ col }: { col: ProdSortKey }) {
    return sortKey === col
      ? sortAsc ? <ChevronUp size={12} className="text-blue-500" /> : <ChevronDown size={12} className="text-blue-500" />
      : <ChevronUp size={12} className="text-gray-300" />
  }
  const TH = ({ col, children, right }: { col: ProdSortKey; children: React.ReactNode; right?: boolean }) => (
    <th onClick={() => handleSort(col)} className={`cursor-pointer select-none whitespace-nowrap px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-gray-500 hover:text-gray-700 ${right ? 'text-right' : 'text-left'}`}>
      <span className="inline-flex items-center gap-1">{children}<SortIcon col={col} /></span>
    </th>
  )
  const fmtH = (h: number | null) => h == null ? '—' : h < 24 ? `${h}h` : `${(h / 24).toFixed(1)}d`
  return (
    <div
      className="rounded-xl border bg-white"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <div className="border-b px-5 py-4" style={{ borderColor: 'var(--phc-border-subtle)' }}>
        <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.inspectorProductivity')}</h3>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>{t('reports.inspectorProductivitySub')}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-100 bg-gray-50">
            <tr>
              <TH col="fullName">{t('reports.colInspector')}</TH>
              <TH col="assignedCount" right>{t('reports.colAssigned')}</TH>
              <TH col="resolvedCount" right>{t('reports.colResolved')}</TH>
              <TH col="resolutionRate" right>{t('reports.colRate')}</TH>
              <TH col="avgResponseH" right>{t('reports.colAvgResponse')}</TH>
              <TH col="reportCount" right>{t('reports.colReports')}</TH>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? Array.from({ length: 4 }).map((_, i) => (
              <tr key={i}>{Array.from({ length: 6 }).map((_, j) => <td key={j} className="px-3 py-3"><div className="h-4 animate-pulse rounded bg-gray-100" /></td>)}</tr>
            )) : sorted.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-gray-400">{t('reports.noInspectorActivity')}</td></tr>
            ) : sorted.map(row => (
              <tr key={row.id} className="hover:bg-gray-50/60 transition-colors">
                <td className="px-3 py-3"><div className="font-medium text-gray-800">{row.fullName}</div>{row.employeeId && <div className="text-xs text-gray-400">{row.employeeId}</div>}</td>
                <td className="px-3 py-3 text-right tabular-nums text-gray-700">{row.assignedCount}</td>
                <td className="px-3 py-3 text-right tabular-nums text-gray-700">{row.resolvedCount}</td>
                <td className="px-3 py-3 text-right">
                  {row.resolutionRate != null
                    ? <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${row.resolutionRate >= 80 ? 'bg-emerald-50 text-emerald-700' : row.resolutionRate >= 50 ? 'bg-yellow-50 text-yellow-700' : 'bg-red-50 text-red-600'}`}>{row.resolutionRate}%</span>
                    : <span className="text-gray-400">—</span>}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-gray-600">{fmtH(row.avgResponseH)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-gray-700">{row.reportCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Top Pest Types chart ──────────────────────────────────────────────────────

// Green shade: highest count → darkest green (L 45%), lowest → lightest (L 85%)
function getPestGreen(value: number, max: number): string {
  const ratio = value / (max || 1)
  const lightness = Math.round(85 - ratio * 40)
  return `hsl(140, 60%, ${lightness}%)`
}

type PeriodFilter = 'ALL' | 'DAY' | 'NIGHT'

function TopPestTypesChart({ params }: { params: ReportParams }) {
  const { t, i18n } = useTranslation()
  const { data, isLoading } = usePestTypeAggregation(params)
  const isAr = i18n.language === 'ar'

  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('ALL')

  // Filter complaints by work period then aggregate by pest type — all local, no extra API call
  const { chartData, displayTotal } = useMemo(() => {
    if (!data) return { chartData: [], displayTotal: 0 }

    const filtered = periodFilter === 'ALL'
      ? data.complaints
      : data.complaints.filter(c => c.latestWorkPeriod === periodFilter)

    const map: Record<string, { name: string; nameAr: string | null; count: number }> = {}
    for (const c of filtered) {
      const key = c.pestType.id
      if (!map[key]) map[key] = { name: c.pestType.name, nameAr: c.pestType.nameAr, count: 0 }
      map[key].count++
    }

    const sampleSize = filtered.length
    const items = Object.values(map)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((item) => ({
        name:  isAr ? (item.nameAr ?? item.name) : item.name,
        count: item.count,
        pct:   sampleSize > 0 ? Math.round((item.count / sampleSize) * 100) : 0,
      }))

    return {
      chartData:    items,
      // For ALL: show real API total; for DAY/NIGHT: show the filtered sample count
      displayTotal: periodFilter === 'ALL' ? data.total : sampleSize,
    }
  }, [data, periodFilter, isAr])

  const PERIOD_PILLS: { key: PeriodFilter; label: string; icon: string }[] = [
    { key: 'ALL',   label: t('filters.all'),   icon: '' },
    { key: 'DAY',   label: t('filters.day'),   icon: '☀️' },
    { key: 'NIGHT', label: t('filters.night'), icon: '🌙' },
  ]

  const pillCls = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
      active
        ? 'bg-blue-600 text-white shadow-sm'
        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
    }`

  return (
    <div
      className="rounded-xl border bg-white p-5"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      {/* Header row: title + filter pills */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>
            {t('reports.topPestTypes')}
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>
            {t('reports.topPestTypesSub')}
          </p>
        </div>

        {/* Period filter pills */}
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--phc-text-muted)' }}>
            {t('filters.filterByPeriod')}
          </span>
          <div className="flex gap-1">
            {PERIOD_PILLS.map(pill => (
              <button
                key={pill.key}
                onClick={() => setPeriodFilter(pill.key)}
                className={pillCls(periodFilter === pill.key)}
              >
                {pill.icon && <span>{pill.icon}</span>}
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chart body */}
      {isLoading ? (
        <div className="mt-4 h-52 animate-pulse rounded-lg bg-gray-100" />
      ) : !data || chartData.length === 0 ? (
        <EmptyChart label={t('reports.topPestTypesEmpty')} />
      ) : (
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">
          {/* Horizontal bar chart */}
          <div className="h-52 min-w-0 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 36, bottom: 4, left: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#9ca3af' }}
                  allowDecimals={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#6b7280' }}
                  width={110}
                  tickFormatter={(v: string) => (v.length > 15 ? `${v.slice(0, 14)}…` : v)}
                />
                <Tooltip
                  formatter={(v: number, _: string, props: { payload?: { pct?: number } }) =>
                    [`${v} (${props.payload?.pct ?? 0}%)`, t('reports.colPestType')]
                  }
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
                  cursor={{ fill: '#f9fafb' }}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={32}>
                  {chartData.map((entry, i) => (
                    <Cell
                      key={i}
                      fill={getPestGreen(entry.count, chartData[0]?.count ?? 1)}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Legend with count + percentage */}
          <div className="shrink-0 space-y-1.5 sm:w-44">
            <p className="mb-2 text-xs text-gray-400">
              {t('common.total')}{' '}
              <span className="font-semibold text-gray-700">
                {displayTotal.toLocaleString()}
              </span>
            </p>
            {chartData.map((d, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: getPestGreen(d.count, chartData[0]?.count ?? 1) }}
                />
                <span className="flex-1 truncate text-gray-600" title={d.name}>
                  {d.name}
                </span>
                <span className="font-semibold text-gray-800 tabular-nums">{d.count}</span>
                <span className="w-10 text-right text-gray-400 tabular-nums">{d.pct}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Overview tab ──────────────────────────────────────────────────────────────

function OverviewTab({ params }: { params: ReportParams }) {
  const { t } = useTranslation()
  const { data: kpis,   isLoading: kL } = useKpis(params)
  const { data: status, isLoading: sL } = useComplaintsByStatus(params)
  const { data: produc, isLoading: pL } = useInspectorProductivity(params)

  const fmtH = (h: number | null) => h == null ? '—' : h < 24 ? h : (h / 24).toFixed(1)
  const unitH = (h: number | null) => h == null ? undefined : h < 24 ? 'h' : 'd'

  const kpiCards = kpis ? [
    { label: t('reports.kpiTotalComplaints'),  value: kpis.current.total.toLocaleString(),       change: kpis.changes.total,          icon: ClipboardList, iconBg: 'bg-blue-50',    iconFg: 'text-blue-600'    },
    { label: t('reports.kpiResolved'),         value: kpis.current.resolved.toLocaleString(),    change: null,                        icon: CheckCircle2,  iconBg: 'bg-emerald-50', iconFg: 'text-emerald-600' },
    { label: t('reports.kpiResolutionRate'),   value: kpis.current.resolutionRate ?? '—',        unit: kpis.current.resolutionRate != null ? '%' : undefined,  change: kpis.changes.resolutionRate, icon: TrendingUp, iconBg: 'bg-violet-50', iconFg: 'text-violet-600' },
    { label: t('reports.kpiAvgResponseTime'),  value: fmtH(kpis.current.avgResponseH),           unit: unitH(kpis.current.avgResponseH),  change: kpis.changes.avgResponseH,   icon: Clock,        iconBg: 'bg-amber-50',   iconFg: 'text-amber-600'   },
    { label: t('reports.kpiAvgResolution'),    value: fmtH(kpis.current.avgResolutionH),         unit: unitH(kpis.current.avgResolutionH), change: kpis.changes.avgResolutionH, icon: Timer,        iconBg: 'bg-orange-50',  iconFg: 'text-orange-600'  },
    { label: t('reports.kpiActiveBacklog'),    value: kpis.current.backlog.toLocaleString(),      change: kpis.changes.backlog,        icon: AlertCircle,   iconBg: 'bg-red-50',     iconFg: 'text-red-500'     },
  ] : Array.from({ length: 6 }).map(() => ({ label: '', value: 0, change: null, icon: ClipboardList, iconBg: 'bg-gray-50', iconFg: 'text-gray-300' }))

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((c, i) => <KpiCard key={i} {...c} change={c.change ?? null} loading={kL} />)}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <StatusDonut data={status?.data ?? []} total={status?.total ?? 0} loading={sL} />
        </div>
        <div className="lg:col-span-3">
          <InspectorTable data={produc?.data ?? []} loading={pL} />
        </div>
      </div>
      <TopPestTypesChart params={params} />
    </div>
  )
}

// ── Response Time tab ─────────────────────────────────────────────────────────

function fmtPeriod(period: string, bucket: 'day' | 'week' | 'month'): string {
  const d = new Date(period + 'T00:00:00Z')
  return bucket === 'month'
    ? d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function fmtHours(h: number): string {
  return h < 24 ? `${h}h` : `${(h / 24).toFixed(1)}d`
}

function ResponseTimeTab({ params }: { params: ReportParams }) {
  const { t } = useTranslation()
  const { data, isLoading } = useResponseTime(params)

  const trend = data?.trend ?? []
  const sla   = data?.slaBreach ?? []
  const bucket = data?.bucket ?? 'day'

  const trendChartData = trend.map(p => ({
    label:          fmtPeriod(p.period, bucket),
    avgResponseH:   p.avgResponseH,
    avgResolutionH: p.avgResolutionH,
  }))

  const slaChartData = sla.map(s => ({
    severity:   s.severity,
    breachRate: s.breachRate ?? 0,
    total:      s.total,
    breached:   s.breached,
    fill:       SEVERITY_COLORS[s.severity] ?? '#94a3b8',
  }))

  const slaThresholds: Record<string, string> = {
    CRITICAL: '4 h', HIGH: '24 h', MEDIUM: '72 h', LOW: '168 h',
  }

  return (
    <div className="space-y-6">
      {/* Trend line chart */}
      <div
        className="rounded-xl border bg-white p-5"
        style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
      >
        <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.responseTrendTitle')}</h3>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>{t('reports.responseTrendSub')}</p>
        <div className="mt-4 flex gap-4 text-xs">
          <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-sm bg-blue-500" />{t('reports.avgResponse')}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-sm bg-orange-400" />{t('reports.avgResolution')}</span>
        </div>
        {isLoading
          ? <div className="mt-4 h-52 animate-pulse rounded-lg bg-gray-100" />
          : trendChartData.length < 2
            ? <EmptyChart label={t('reports.notEnoughData')} />
            : (
              <div className="mt-4 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendChartData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#9ca3af' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} tickFormatter={fmtHours} width={42} />
                    <Tooltip
                      formatter={(v: number, n: string) => [fmtHours(v), n === 'avgResponseH' ? 'Avg Response' : 'Avg Resolution']}
                      labelStyle={{ fontSize: 12, fontWeight: 600 }}
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
                    />
                    <Line type="monotone" dataKey="avgResponseH"   stroke="#3b82f6" strokeWidth={2} dot={false} connectNulls />
                    <Line type="monotone" dataKey="avgResolutionH" stroke="#fb923c" strokeWidth={2} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )
        }
      </div>

      {/* SLA breach bar chart */}
      <div
        className="rounded-xl border bg-white p-5"
        style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
      >
        <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.slaBreachTitle')}</h3>
        <p className="mt-0.5 text-xs text-gray-400">
          % of assigned complaints that exceeded their response-time SLA
          (CRITICAL&nbsp;4h · HIGH&nbsp;24h · MEDIUM&nbsp;72h · LOW&nbsp;168h)
        </p>
        {isLoading
          ? <div className="mt-4 h-52 animate-pulse rounded-lg bg-gray-100" />
          : slaChartData.length === 0
            ? <EmptyChart label={t('reports.noDataPeriod')} />
            : (
              <div className="mt-4 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={slaChartData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                    <XAxis dataKey="severity" tick={{ fontSize: 11, fill: '#9ca3af' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} tickFormatter={v => `${v}%`} width={38} domain={[0, 100]} />
                    <Tooltip
                      formatter={(v: number, _: string, props: { payload?: { total?: number; breached?: number; severity?: string } }) => {
                        const p = props.payload ?? {}
                        return [`${v}% (${p.breached ?? 0}/${p.total ?? 0}) — SLA: ${slaThresholds[p.severity ?? ''] ?? ''}`, 'Breach Rate']
                      }}
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
                    />
                    <Bar dataKey="breachRate" radius={[4, 4, 0, 0]}>
                      {slaChartData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} fillOpacity={0.8} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )
        }

        {/* Summary table */}
        {!isLoading && sla.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="py-1.5 text-left font-medium text-gray-500">{t('reports.slaColSeverity')}</th>
                  <th className="py-1.5 text-right font-medium text-gray-500">{t('reports.slaColSla')}</th>
                  <th className="py-1.5 text-right font-medium text-gray-500">{t('reports.slaColTotal')}</th>
                  <th className="py-1.5 text-right font-medium text-gray-500">{t('reports.slaColBreached')}</th>
                  <th className="py-1.5 text-right font-medium text-gray-500">{t('reports.slaColRate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {sla.map(s => (
                  <tr key={s.severity}>
                    <td className="py-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SEVERITY_COLORS[s.severity] ?? '#94a3b8' }} />
                        {s.severity}
                      </span>
                    </td>
                    <td className="py-1.5 text-right text-gray-400">{slaThresholds[s.severity] ?? '—'}</td>
                    <td className="py-1.5 text-right text-gray-700 tabular-nums">{s.total}</td>
                    <td className="py-1.5 text-right text-gray-700 tabular-nums">{s.breached}</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {s.breachRate != null
                        ? <span className={`font-semibold ${s.breachRate > 50 ? 'text-red-600' : s.breachRate > 20 ? 'text-amber-600' : 'text-emerald-600'}`}>{s.breachRate}%</span>
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Follow-ups tab ────────────────────────────────────────────────────────────

type FuSortKey = 'fullName' | 'onTime' | 'late' | 'pending' | 'overdue' | 'total' | 'completionRate' | 'onTimeRate'

function FollowUpsTab({ params }: { params: ReportParams }) {
  const { t } = useTranslation()
  const { data, isLoading } = useFollowUpCompletion(params)

  const [sortKey, setSortKey] = useState<FuSortKey>('total')
  const [sortAsc, setSortAsc] = useState(false)
  function handleSort(k: FuSortKey) { if (sortKey === k) setSortAsc(p => !p); else { setSortKey(k); setSortAsc(false) } }

  const summary = data?.summary ?? []
  const inspectors = data?.byInspector ?? []

  const donutData = summary
    .filter(s => s.count > 0)
    .map(s => ({
      name:  FOLLOWUP_LABELS[s.status] ?? s.status,
      value: s.count,
      pct:   s.percentage,
      fill:  FOLLOWUP_COLORS[s.status] ?? '#94a3b8',
    }))

  const total = summary.reduce((a, s) => a + s.count, 0)

  const sortedInsp = useMemo(() => [...inspectors].sort((a, b) => {
    const va = a[sortKey] ?? -Infinity
    const vb = b[sortKey] ?? -Infinity
    return sortAsc ? (va < vb ? -1 : va > vb ? 1 : 0) : (va > vb ? -1 : va < vb ? 1 : 0)
  }), [inspectors, sortKey, sortAsc])

  function SortIcon({ col }: { col: FuSortKey }) {
    return sortKey === col
      ? sortAsc ? <ChevronUp size={12} className="text-blue-500" /> : <ChevronDown size={12} className="text-blue-500" />
      : <ChevronUp size={12} className="text-gray-300" />
  }
  const TH = ({ col, children, right }: { col: FuSortKey; children: React.ReactNode; right?: boolean }) => (
    <th onClick={() => handleSort(col)} className={`cursor-pointer select-none whitespace-nowrap px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-gray-500 hover:text-gray-700 ${right ? 'text-right' : 'text-left'}`}>
      <span className="inline-flex items-center gap-1">{children}<SortIcon col={col} /></span>
    </th>
  )

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Donut — 2/5 */}
        <div className="lg:col-span-2">
          <div
            className="rounded-xl border bg-white p-5"
            style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
          >
            <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.followUpCompletionTitle')}</h3>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>{t('reports.followUpCompletionSub')}</p>
            {isLoading
              ? <div className="mt-6 flex items-center justify-center"><div className="h-52 w-52 animate-pulse rounded-full bg-gray-100" /></div>
              : total === 0 ? <EmptyChart label={t('reports.noFollowUpsDue')} />
              : (
                <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="h-52 w-full shrink-0 sm:w-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={donutData} cx="50%" cy="50%" innerRadius="58%" outerRadius="80%" paddingAngle={2} dataKey="value" nameKey="name">
                          {donutData.map(e => <Cell key={e.name} fill={e.fill} />)}
                        </Pie>
                        <Tooltip formatter={(v: number, n: string) => [`${v} (${donutData.find(d => d.name === n)?.pct ?? 0}%)`, n]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <p className="mb-2 text-xs text-gray-400">{t('common.total')} <span className="font-semibold text-gray-700">{total}</span></p>
                    {summary.map(s => (
                      <div key={s.status} className="flex items-center gap-2 text-xs">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: FOLLOWUP_COLORS[s.status] ?? '#94a3b8' }} />
                        <span className="flex-1 text-gray-600">{FOLLOWUP_LABELS[s.status]}</span>
                        <span className="font-semibold text-gray-800 tabular-nums">{s.count}</span>
                        <span className="w-10 text-right text-gray-400 tabular-nums">{s.percentage}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            }
          </div>
        </div>

        {/* Inspector table — 3/5 */}
        <div className="lg:col-span-3">
          <div
            className="rounded-xl border bg-white"
            style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
          >
            <div className="border-b px-5 py-4" style={{ borderColor: 'var(--phc-border-subtle)' }}>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.followUpByInspector')}</h3>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>{t('reports.followUpByInspectorSub')}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-gray-100 bg-gray-50">
                  <tr>
                    <TH col="fullName">{t('reports.colInspector')}</TH>
                    <TH col="onTime"   right><span className="text-emerald-600">{t('reports.colOnTime')}</span></TH>
                    <TH col="late"     right><span className="text-amber-500">{t('reports.colLate')}</span></TH>
                    <TH col="pending"  right><span className="text-blue-500">{t('reports.colPending')}</span></TH>
                    <TH col="overdue"  right><span className="text-red-500">{t('reports.colOverdue')}</span></TH>
                    <TH col="total"    right>{t('reports.colTotal')}</TH>
                    <TH col="onTimeRate" right>{t('reports.colOnTimeRate')}</TH>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {isLoading ? Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>{Array.from({ length: 7 }).map((_, j) => <td key={j} className="px-3 py-3"><div className="h-4 animate-pulse rounded bg-gray-100" /></td>)}</tr>
                  )) : sortedInsp.length === 0 ? (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-gray-400">{t('reports.noFollowUpActivity')}</td></tr>
                  ) : sortedInsp.map((r: FollowUpInspectorRow) => (
                    <tr key={r.id} className="hover:bg-gray-50/60 transition-colors">
                      <td className="px-3 py-3">
                        <div className="font-medium text-gray-800">{r.fullName}</div>
                        {r.employeeId && <div className="text-xs text-gray-400">{r.employeeId}</div>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-emerald-600 font-medium">{r.onTime}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-amber-500 font-medium">{r.late}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-blue-500 font-medium">{r.pending}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-red-500 font-medium">{r.overdue}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-gray-700">{r.total}</td>
                      <td className="px-3 py-3 text-right">
                        {r.onTimeRate != null
                          ? <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${r.onTimeRate >= 80 ? 'bg-emerald-50 text-emerald-700' : r.onTimeRate >= 50 ? 'bg-yellow-50 text-yellow-700' : 'bg-red-50 text-red-600'}`}>{r.onTimeRate}%</span>
                          : <span className="text-gray-400">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Worker date range type ────────────────────────────────────────────────────

interface WorkerDateRange { from: string; to: string }

// ── DateRangePicker ───────────────────────────────────────────────────────────

function DateRangePicker({
  value,
  onChange,
}: {
  value:    WorkerDateRange | null
  onChange: (v: WorkerDateRange | null) => void
}) {
  const { t } = useTranslation()
  const [mode,       setMode]       = useState<'preset' | 'custom'>('preset')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo,   setCustomTo]   = useState('')

  const rangePresets: { label: string; value: WorkerDateRange | null }[] = [
    { label: t('reports.filterAllTime'), value: null },
    { label: t('reports.filterToday'),   value: { from: today(), to: today() } },
    { label: t('reports.filterLast7d'),  value: { from: daysAgo(6),  to: today() } },
    { label: t('reports.filterLast30d'), value: { from: daysAgo(29), to: today() } },
  ]

  const activePreset =
    mode === 'custom' ? t('reports.filterCustom')
    : rangePresets.find(p =>
        p.value === null
          ? value === null
          : p.value?.from === value?.from && p.value?.to === value?.to
      )?.label ?? t('reports.filterAllTime')

  function selectPreset(v: WorkerDateRange | null) {
    onChange(v); setMode('preset')
  }

  function applyCustom() {
    if (customFrom && customTo && customFrom <= customTo) {
      onChange({ from: customFrom, to: customTo }); setMode('custom')
    }
  }

  const btnCls = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
      active ? 'bg-blue-600 text-white shadow-sm' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
    }`

  return (
    <div className="flex flex-wrap items-center gap-2">
      {rangePresets.map(p => (
        <button key={p.label} onClick={() => selectPreset(p.value)}
          className={btnCls(mode !== 'custom' && activePreset === p.label)}>
          {p.label}
        </button>
      ))}
      <button onClick={() => setMode(m => m === 'custom' ? 'preset' : 'custom')}
        className={btnCls(mode === 'custom')}>
        {t('reports.filterCustom')}
      </button>
      {mode === 'custom' && (
        <>
          <div className="hidden h-5 w-px bg-gray-200 sm:block" />
          <div className="flex items-center gap-2">
            <input type="date" value={customFrom} max={customTo || today()}
              onChange={e => setCustomFrom(e.target.value)}
              className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            <span className="text-xs text-gray-400">{t('common.to')}</span>
            <input type="date" value={customTo} min={customFrom} max={today()}
              onChange={e => setCustomTo(e.target.value)}
              className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            <button onClick={applyCustom}
              disabled={!customFrom || !customTo || customFrom > customTo}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40 hover:bg-blue-700">
              {t('common.apply')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// ── Worker Details Modal ──────────────────────────────────────────────────────

function WorkerDetailsModal({
  worker,
  onClose,
  range,
}: {
  worker:  { id: string; fullName: string }
  onClose: () => void
  range?:  WorkerDateRange | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data = [], isLoading } = useWorkerDetails(worker.id, range)
  const [pill, setPill] = useState<'all' | 'RESOLVED' | 'PENDING_FOLLOW_UP'>('all')

  const handleKeyDown = (e: React.KeyboardEvent) => { if (e.key === 'Escape') onClose() }

  const fmtDate = (d: string) =>
    new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
    })

  const newestDate  = useMemo(
    () => data.reduce<string>((m, r) => (r.visitDate > m ? r.visitDate : m), ''),
    [data],
  )
  const lastActivity = newestDate ? fmtDate(newestDate) : '—'

  const filtered = useMemo(
    () => pill === 'all' ? data : data.filter(r => r.status === pill),
    [data, pill],
  )

  const PILLS = [
    { key: 'all'               as const, label: 'All'       },
    { key: 'RESOLVED'          as const, label: 'Resolved'  },
    { key: 'PENDING_FOLLOW_UP' as const, label: 'Follow-up' },
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose} onKeyDown={handleKeyDown}
      role="dialog" aria-modal="true" aria-label={`${worker.fullName} activity`}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header — name + summary + filter pills */}
        <div className="border-b border-gray-100 px-5 py-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold text-gray-800">{worker.fullName}</h2>
              {!isLoading && (
                <div className="mt-1.5 flex items-center gap-3 text-xs text-gray-500">
                  <span>
                    <span className="font-semibold tabular-nums text-gray-800">{data.length}</span>
                    {' '}job{data.length !== 1 ? 's' : ''} in range
                  </span>
                  <span className="text-gray-300">·</span>
                  <span>Last: <span className="font-medium text-gray-700">{lastActivity}</span></span>
                </div>
              )}
            </div>
            <button onClick={onClose}
              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
              aria-label="Close">
              <X size={16} />
            </button>
          </div>

          {/* Status filter pills */}
          {!isLoading && data.length > 0 && (
            <div className="mt-3 flex gap-1.5">
              {PILLS.map(p => (
                <button key={p.key} onClick={() => setPill(p.key)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    pill === p.key
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  }`}>
                  {p.label}
                  {p.key !== 'all' && (
                    <span className="ml-1 tabular-nums opacity-70">
                      ({data.filter(r => r.status === p.key).length})
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 animate-pulse rounded-lg bg-gray-100" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-gray-400">
              <BarChart2 size={32} strokeWidth={1.5} />
              <p className="text-sm">
                {data.length === 0 ? t('reports.workerModalNoActivity') : t('reports.workerModalNoMatch')}
              </p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 border-b border-gray-100 bg-gray-50">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colComplaintNum')}</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colPestType')}</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colLocation')}</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colStatus')}</th>
                  <th className="px-4 py-2.5 text-center text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colPeriod')}</th>
                  <th className="px-4 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colExecutionTime')}</th>
                  <th className="px-4 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colVisitDate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {(filtered as WorkerDetailItem[]).map((row, i) => {
                  const isNewest = newestDate !== '' && row.visitDate === newestDate
                  return (
                    <tr key={i}
                      onClick={() => { navigate(complaintDetailPath(row.complaintId)); onClose() }}
                      className={`cursor-pointer transition-colors hover:bg-blue-50/60 ${isNewest ? 'bg-emerald-50/40' : ''}`}
                      title="Go to complaint"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-600">
                        {row.complaintNumber}
                      </td>
                      <td className="px-4 py-3 text-gray-700">{row.pestType}</td>
                      <td className="max-w-[160px] truncate px-4 py-3 text-xs text-gray-500"
                          title={row.location}>
                        {row.location === 'N/A' ? '—' : row.location}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-block rounded-full px-2 py-0.5 text-xs font-medium text-white"
                          style={{ backgroundColor: STATUS_COLORS[row.status] ?? '#94a3b8' }}>
                          {STATUS_LABELS[row.status] ?? row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-sm">
                        {row.workPeriod === 'DAY'
                          ? <span title="Day shift">☀️</span>
                          : row.workPeriod === 'NIGHT'
                          ? <span title="Night shift">🌙</span>
                          : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs text-gray-500 whitespace-nowrap">
                        {row.executedAt
                          ? new Date(row.executedAt).toLocaleString('en-GB', {
                              day: 'numeric', month: 'short',
                              hour: '2-digit', minute: '2-digit',
                            })
                          : <span className="text-gray-300">—</span>}
                      </td>
                      <td className={`px-4 py-3 text-right tabular-nums text-xs ${isNewest ? 'font-semibold text-emerald-700' : 'text-gray-500'}`}>
                        {fmtDate(row.visitDate)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        {!isLoading && data.length > 0 && (
          <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-xs text-gray-400">
            {filtered.length !== data.length
              ? <span>Showing {filtered.length} of {data.length}</span>
              : <span />}
            <span>{t('reports.workerModalClickHint')}</span>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Workers Performance chart ─────────────────────────────────────────────────

function WorkersPerformanceChart({
  data,
  isLoading,
}: {
  data:      Array<{ id: string; fullName: string; jobs: number; lastActivity: string | null }>
  isLoading: boolean
}) {
  const { t } = useTranslation()
  const top5    = useMemo(
    () => [...data].sort((a, b) => b.jobs - a.jobs).slice(0, 5),
    [data],
  )
  const maxJobs = top5[0]?.jobs ?? 0
  const hasJobs = maxJobs > 0

  // Hide chart (not the table) when no one has done any work yet
  if (!isLoading && !hasJobs) return null

  const chartData = top5.map(w => ({ name: w.fullName, jobs: w.jobs }))

  return (
    <div className="border-b border-gray-100 px-5 pb-5 pt-4">
      <p className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-500">
        {t('reports.top5Workers')}
      </p>
      {isLoading ? (
        <div className="h-44 animate-pulse rounded-lg bg-gray-100" />
      ) : (
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickFormatter={(v: string) => v.split(' ')[0]}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                allowDecimals={false}
                width={28}
              />
              <Tooltip
                formatter={(v: number) => [v, 'Jobs']}
                labelStyle={{ fontSize: 12, fontWeight: 600 }}
                contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
                cursor={{ fill: '#f9fafb' }}
              />
              <Bar dataKey="jobs" radius={[4, 4, 0, 0]} maxBarSize={56}>
                {chartData.map((entry, i) => (
                  <Cell
                    key={i}
                    fill={entry.jobs === maxJobs ? '#f59e0b' : '#3b82f6'}
                    fillOpacity={0.85}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

// ── Workers Performance table ─────────────────────────────────────────────────

function WorkersPerformanceSection({ range }: { range?: WorkerDateRange | null }) {
  const { t } = useTranslation()
  const { data = [], isLoading } = useWorkersAnalytics(range)
  const [selectedWorker, setSelectedWorker] = useState<{ id: string; fullName: string } | null>(null)

  return (
    <>
    {selectedWorker && (
      <WorkerDetailsModal
        worker={selectedWorker}
        onClose={() => setSelectedWorker(null)}
        range={range}
      />
    )}
    <div
      className="rounded-xl border bg-white"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <div className="border-b px-5 py-4" style={{ borderColor: 'var(--phc-border-subtle)' }}>
        <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.workersPerformanceTitle')}</h3>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>
          {range ? `${range.from} → ${range.to}` : t('reports.filterAllTime')} · field-report participation per worker
        </p>
      </div>
      <WorkersPerformanceChart data={data} isLoading={isLoading} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-100 bg-gray-50">
            <tr>
              <th className="w-10 px-3 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">#</th>
              <th className="px-3 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colWorker')}</th>
              <th className="px-3 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colJobs')}</th>
              <th className="px-3 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-gray-500">☀️ {t('dashboard.day')}</th>
              <th className="px-3 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-gray-500">🌙 {t('dashboard.night')}</th>
              <th className="px-3 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-gray-500">{t('reports.colLastActivity')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {isLoading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="px-3 py-3">
                        <div className="h-4 animate-pulse rounded bg-gray-100" />
                      </td>
                    ))}
                  </tr>
                ))
              : data.length === 0
              ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-gray-400">
                      {t('reports.noWorkersAssigned')}
                    </td>
                  </tr>
                )
              : data.map((w, i) => (
                  <tr key={w.id} className="transition-colors hover:bg-gray-50/60">
                    <td className="px-3 py-3 text-xs tabular-nums text-gray-400">{i + 1}</td>
                    <td className="px-3 py-3 font-medium text-gray-800">
                      <button
                        onClick={() => setSelectedWorker({ id: w.id, fullName: w.fullName })}
                        className="text-left text-blue-700 hover:underline"
                      >
                        {w.fullName}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-700">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        w.jobs >= 10 ? 'bg-emerald-50 text-emerald-700'
                        : w.jobs >= 5  ? 'bg-blue-50 text-blue-700'
                        : w.jobs >  0  ? 'bg-gray-100 text-gray-600'
                        : 'text-gray-400'
                      }`}>
                        {w.jobs}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs text-amber-600 font-medium">
                      {w.dayJobs > 0 ? w.dayJobs : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs text-indigo-600 font-medium">
                      {w.nightJobs > 0 ? w.nightJobs : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-500 text-xs">
                      {w.lastActivity ?? '—'}
                    </td>
                  </tr>
                ))
            }
          </tbody>
        </table>
      </div>
    </div>
    </>
  )
}

// =============================================================================
// WorkersInspectorsMatrixSection
// =============================================================================

type MatrixSortKey = 'workerName' | 'inspectorName' | 'jobs' | 'lastActivity'

function WorkersInspectorsMatrixSection({ range }: { range?: WorkerDateRange | null }) {
  const { t } = useTranslation()
  const { data = [], isLoading } = useWorkersInspectors(range)

  const [sortKey, setSortKey] = useState<MatrixSortKey>('jobs')
  const [sortAsc, setSortAsc] = useState(false)

  function handleSort(k: MatrixSortKey) {
    if (sortKey === k) setSortAsc(p => !p)
    else { setSortKey(k); setSortAsc(k === 'workerName' || k === 'inspectorName') }
  }

  const sorted = useMemo(() => {
    return [...data].sort((a, b) => {
      const va = a[sortKey] ?? (sortKey === 'jobs' ? -Infinity : '')
      const vb = b[sortKey] ?? (sortKey === 'jobs' ? -Infinity : '')
      if (va < vb) return sortAsc ? -1 : 1
      if (va > vb) return sortAsc ? 1 : -1
      return 0
    })
  }, [data, sortKey, sortAsc])

  // Track worker-group boundaries for visual separators (only when sorted by jobs, natural grouping)
  const showGroupBorder = (i: number) =>
    sortKey === 'jobs' && i > 0 && sorted[i].workerId !== sorted[i - 1].workerId

  function SortIcon({ col }: { col: MatrixSortKey }) {
    return sortKey === col
      ? sortAsc
        ? <ChevronUp   size={12} className="text-blue-500" />
        : <ChevronDown size={12} className="text-blue-500" />
      : <ChevronUp size={12} className="text-gray-300" />
  }

  const TH = ({
    col, children, right,
  }: { col: MatrixSortKey; children: React.ReactNode; right?: boolean }) => (
    <th
      onClick={() => handleSort(col)}
      className={`cursor-pointer select-none whitespace-nowrap px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-gray-500 hover:text-gray-700 ${right ? 'text-right' : 'text-left'}`}
    >
      <span className="inline-flex items-center gap-1">{children}<SortIcon col={col} /></span>
    </th>
  )

  const fmtDate = (d: string | null) =>
    d
      ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {
          day: 'numeric', month: 'short', year: 'numeric',
        })
      : '—'

  return (
    <div
      className="rounded-xl border bg-white"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <div className="border-b px-5 py-4" style={{ borderColor: 'var(--phc-border-subtle)' }}>
        <h3 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>{t('reports.workerCollabTitle')}</h3>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>
          Field reports shared between each worker and inspector
          {range ? ` · ${range.from} → ${range.to}` : ` — ${t('reports.filterAllTime')}`}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-100 bg-gray-50">
            <tr>
              <th className="w-10 px-3 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                #
              </th>
              <TH col="workerName">{t('reports.colWorker')}</TH>
              <TH col="inspectorName">{t('reports.colInspector')}</TH>
              <TH col="jobs" right>{t('reports.colJobs')}</TH>
              <TH col="lastActivity" right>{t('reports.colLastActivity')}</TH>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {isLoading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 5 }).map((_, j) => (
                      <td key={j} className="px-3 py-3">
                        <div className="h-4 animate-pulse rounded bg-gray-100" />
                      </td>
                    ))}
                  </tr>
                ))
              : sorted.length === 0
              ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-sm text-gray-400">
                      {t('reports.noCollaborations')}
                    </td>
                  </tr>
                )
              : (sorted as WorkersInspectorsMatrixItem[]).map((row, i) => (
                  <tr
                    key={`${row.workerId}-${row.inspectorId}`}
                    className={`transition-colors hover:bg-gray-50/60 ${showGroupBorder(i) ? 'border-t-2 border-gray-100' : ''}`}
                  >
                    <td className="px-3 py-3 text-xs tabular-nums text-gray-400">{i + 1}</td>

                    {/* Worker name */}
                    <td className="px-3 py-3">
                      <span className="font-medium text-blue-700">{row.workerName}</span>
                    </td>

                    {/* Inspector name */}
                    <td className="px-3 py-3">
                      <div className="font-medium text-gray-800">{row.inspectorName}</div>
                    </td>

                    {/* Jobs badge — same style as Workers Performance table */}
                    <td className="px-3 py-3 text-right">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        row.jobs >= 10 ? 'bg-emerald-50 text-emerald-700'
                        : row.jobs >= 5  ? 'bg-blue-50   text-blue-700'
                        : row.jobs >  0  ? 'bg-gray-100  text-gray-600'
                        : 'text-gray-400'
                      }`}>
                        {row.jobs}
                      </span>
                    </td>

                    {/* Last activity */}
                    <td className="px-3 py-3 text-right text-xs tabular-nums text-gray-500">
                      {fmtDate(row.lastActivity)}
                    </td>
                  </tr>
                ))
            }
          </tbody>
        </table>
      </div>

      {!isLoading && sorted.length > 0 && (
        <div className="border-t border-gray-100 px-5 py-3 text-xs text-gray-400">
          {sorted.length} pair{sorted.length !== 1 ? 's' : ''} ·{' '}
          {new Set(sorted.map(r => r.workerId)).size} worker{new Set(sorted.map(r => r.workerId)).size !== 1 ? 's' : ''} ·{' '}
          {new Set(sorted.map(r => r.inspectorId)).size} inspector{new Set(sorted.map(r => r.inspectorId)).size !== 1 ? 's' : ''}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// ReportsPage
// =============================================================================

type Tab = 'overview' | 'response-time' | 'follow-ups'

const TABS: { id: Tab; labelKey: string }[] = [
  { id: 'overview',      labelKey: 'reports.tabOverview'      },
  { id: 'response-time', labelKey: 'reports.tabResponseTime'  },
  { id: 'follow-ups',    labelKey: 'reports.tabFollowUps'     },
]

export function ReportsPage() {
  const { t } = useTranslation()
  const presets        = useMemo(() => getPresets(), [])
  const defaultPreset  = presets[2]  // Last 30 d

  const [activeTab,    setActiveTab]    = useState<Tab>('overview')
  const [start,        setStart]        = useState(defaultPreset.start)
  const [end,          setEnd]          = useState(defaultPreset.end)
  const [activePreset, setActivePreset] = useState(defaultPreset.label)
  const [workerRange,  setWorkerRange]  = useState<WorkerDateRange | null>(null)

  function applyPreset(p: Preset) { setStart(p.start); setEnd(p.end); setActivePreset(p.label) }
  function handleDate(f: 'start' | 'end', v: string) {
    if (f === 'start') setStart(v); else setEnd(v)
    setActivePreset('custom')
  }

  const presetLabelMap: Record<string, string> = {
    'Today':     t('reports.filterToday'),
    'Last 7 d':  t('reports.filterLast7'),
    'Last 30 d': t('reports.filterLast30'),
    'Last 90 d': t('reports.filterLast90'),
    'This year': t('reports.filterThisYear'),
  }

  const params: ReportParams = { start, end }

  return (
    <div className="space-y-5">
      <PageHeader title={t('reports.title')} description={t('reports.description')} />

      {/* Filter bar */}
      <div
        className="rounded-xl border bg-white px-4 py-3"
        style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {presets.map(p => (
              <button key={p.label} onClick={() => applyPreset(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${activePreset === p.label ? 'bg-brand-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {presetLabelMap[p.label] ?? p.label}
              </button>
            ))}
          </div>
          <div className="hidden h-5 w-px bg-slate-200 sm:block" />
          <div className="flex items-center gap-2">
            <input type="date" value={start} max={end} onChange={e => handleDate('start', e.target.value)}
              className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            <span className="text-xs text-gray-400">{t('common.to')}</span>
            <input type="date" value={end} min={start} max={today()} onChange={e => handleDate('end', e.target.value)}
              className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b" style={{ borderColor: 'var(--phc-border)' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === tab.id
                ? 'border-b-2 border-brand-600 text-brand-600'
                : 'hover:text-slate-700'
            }`}
            style={activeTab !== tab.id ? { color: 'var(--phc-text-muted)' } : {}}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'overview'      && <OverviewTab      params={params} />}
      {activeTab === 'response-time' && <ResponseTimeTab  params={params} />}
      {activeTab === 'follow-ups'    && <FollowUpsTab     params={params} />}


      {/* Workers section date filter */}
      <div
        className="rounded-xl border bg-white px-4 py-3"
        style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--phc-text-muted)' }}>
            {t('reports.workersPeriod')}
          </span>
          <div className="hidden h-4 w-px bg-slate-200 sm:block" />
          <DateRangePicker value={workerRange} onChange={setWorkerRange} />
        </div>
      </div>

      {/* Workers Performance — always visible, below all tabs */}
      <WorkersPerformanceSection range={workerRange} />

      {/* Worker–Inspector collaboration matrix */}
      <WorkersInspectorsMatrixSection range={workerRange} />
    </div>
  )
}
