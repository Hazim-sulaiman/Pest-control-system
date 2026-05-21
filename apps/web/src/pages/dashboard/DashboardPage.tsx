import { useNavigate }        from 'react-router-dom'
import { useTranslation }      from 'react-i18next'
import { useLocalized }        from '@/lib/i18n/localized'
import { AlertTriangle, Clock, CheckCircle, Activity, TrendingUp, Users } from 'lucide-react'
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts'
import { PageHeader }          from '@/components/layout/PageHeader/PageHeader'
import { StatusBadge }         from '@/components/ui/StatusBadge/StatusBadge'
import { useAuthStore }        from '@/store/auth.store'
import { useComplaintStats }   from '@/features/complaints/hooks/useComplaints'
import { useWorkPeriodStats }  from '@/features/reports/hooks/useWorkPeriodStats'
import { usePermission }       from '@/hooks/usePermission'
import { ROUTES, complaintDetailPath } from '@/constants/routes'
import type { ComplaintStatus } from '@/types/domain.types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  })
}

const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: 'text-red-600 bg-red-50',
  HIGH:     'text-orange-600 bg-orange-50',
  MEDIUM:   'text-yellow-600 bg-yellow-50',
  LOW:      'text-green-600 bg-green-50',
}

// ── Sub-components ────────────────────────────────────────────────────────────

function KPICard({
  label,
  value,
  icon: Icon,
  color,
  sub,
}: {
  label: string
  value: number | string
  icon: React.ElementType
  color: string
  sub?: string
}) {
  return (
    <div
      className="rounded-xl border bg-white p-5"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--phc-text-muted)' }}>
            {label}
          </p>
          <p className={`mt-1.5 text-3xl font-bold tabular-nums ${color}`}>{value}</p>
          {sub && <p className="mt-1 text-xs" style={{ color: 'var(--phc-text-muted)' }}>{sub}</p>}
        </div>
        <div className={`rounded-xl p-2.5 ${color.replace('text-', 'bg-').replace('-600', '-50').replace('-400', '-50')}`}>
          <Icon size={20} className={color} />
        </div>
      </div>
    </div>
  )
}

// ── StatusBar ─────────────────────────────────────────────────────────────────

function StatusBar({ byStatus }: { byStatus: Record<string, number> }) {
  const { t } = useTranslation()
  const SHOWN: Array<{ status: ComplaintStatus; label: string }> = [
    { status: 'NEW',               label: 'New' },
    { status: 'ASSIGNED',          label: 'Assigned' },
    { status: 'PENDING_FOLLOW_UP', label: 'Follow-up' },
    { status: 'POSTPONED',         label: 'Postponed' },
    { status: 'RESOLVED',          label: 'Resolved' },
    { status: 'CLOSED',            label: 'Closed' },
    { status: 'CANCELLED',         label: 'Cancelled' },
  ]

  return (
    <div
      className="rounded-xl border bg-white p-6"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <h2 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--phc-text-secondary)' }}>
        <TrendingUp size={15} style={{ color: 'var(--phc-text-muted)' }} />
        {t('dashboard.complaintsByStatus')}
      </h2>
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-7">
        {SHOWN.map(({ status, label }) => {
          const count = byStatus[status] ?? 0
          return (
            <div key={status} className="text-center">
              <p className="text-2xl font-bold text-gray-800">{count}</p>
              <div className="mt-1 flex justify-center">
                <StatusBadge status={status} size="sm" />
              </div>
              <p className="mt-1 text-xs text-gray-400">{label}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Day vs Night section ──────────────────────────────────────────────────────

const PERIOD_COLORS = { DAY: '#f59e0b', NIGHT: '#6366f1' } as const

function WorkPeriodSection() {
  const { data, isLoading } = useWorkPeriodStats()
  const { t }               = useTranslation()

  const chartData = data
    ? [
        { name: 'Day',   value: data.day,   fill: PERIOD_COLORS.DAY   },
        { name: 'Night', value: data.night, fill: PERIOD_COLORS.NIGHT },
      ].filter(d => d.value > 0)
    : []

  return (
    <div
      className="rounded-xl border bg-white p-6"
      style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
    >
      <h2 className="text-sm font-semibold mb-4" style={{ color: 'var(--phc-text-secondary)' }}>
        {t('dashboard.fieldOperations')}
      </h2>

      {isLoading ? (
        <div className="flex gap-4">
          <div className="flex-1 h-20 animate-pulse rounded-lg bg-gray-100" />
          <div className="flex-1 h-20 animate-pulse rounded-lg bg-gray-100" />
          <div className="h-20 w-20 animate-pulse rounded-full bg-gray-100" />
        </div>
      ) : !data || !data.hasData ? (
        <p className="text-sm text-gray-400 py-4 text-center">
          {t('dashboard.noFieldActivity')}
        </p>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {/* Mini KPI cards */}
          <div className="flex gap-3 sm:flex-col sm:gap-3 flex-1">
            {/* Day */}
            <div className="flex-1 rounded-lg bg-amber-50 border border-amber-100 px-4 py-3">
              <p className="text-xs font-medium text-amber-700 mb-0.5">{t('dashboard.dayOperations')}</p>
              <p className="text-2xl font-bold text-amber-700 tabular-nums">{data.day}</p>
              <p className="text-xs text-amber-500 tabular-nums">{data.dayPercentage.toFixed(1)}{t('dashboard.ofTotal')}</p>
            </div>
            {/* Night */}
            <div className="flex-1 rounded-lg bg-indigo-50 border border-indigo-100 px-4 py-3">
              <p className="text-xs font-medium text-indigo-700 mb-0.5">{t('dashboard.nightOperations')}</p>
              <p className="text-2xl font-bold text-indigo-700 tabular-nums">{data.night}</p>
              <p className="text-xs text-indigo-400 tabular-nums">{data.nightPercentage.toFixed(1)}{t('dashboard.ofTotal')}</p>
            </div>
          </div>

          {/* Donut chart */}
          <div className="h-36 w-full sm:w-36 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  cx="50%" cy="50%"
                  innerRadius="55%" outerRadius="80%"
                  paddingAngle={3}
                  dataKey="value"
                  nameKey="name"
                >
                  {chartData.map((entry, i) => (
                    <Cell key={i} fill={entry.fill} fillOpacity={0.9} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: number, n: string) => [v, n]}
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Legend + total */}
          <div className="flex sm:flex-col gap-3 sm:gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-xs text-gray-600">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0" />
              {t('dashboard.day')}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-gray-600">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500 shrink-0" />
              {t('dashboard.night')}
            </div>
            <div className="mt-1 text-xs text-gray-400">
              {t('dashboard.total')}: <span className="font-semibold text-gray-600">{data.total}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export function DashboardPage() {
  const user      = useAuthStore((s) => s.user)
  const navigate  = useNavigate()
  const canCreate = usePermission('complaints:create')
  const { data: stats, isLoading } = useComplaintStats()
  const { t }     = useTranslation()
  const { isAr }  = useLocalized()

  return (
    <div>
      <PageHeader
        title={t('dashboard.welcomeBack', { name: user?.fullName ?? '—' })}
        description={t('dashboard.subtitle')}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 mb-6">
        <KPICard
          label={t('dashboard.activeComplaints')}
          value={isLoading ? '—' : (stats?.totalActive ?? 0)}
          icon={Activity}
          color="text-blue-600"
          sub={t('dashboard.activeComplaintsSub')}
        />
        <KPICard
          label={t('dashboard.overdue')}
          value={isLoading ? '—' : (stats?.overdueCount ?? 0)}
          icon={AlertTriangle}
          color={stats?.overdueCount ? 'text-red-600' : 'text-gray-400'}
          sub={t('dashboard.overdueSub')}
        />
        <KPICard
          label={t('dashboard.pendingFollowUp')}
          value={isLoading ? '—' : (stats?.pendingFollowUp ?? 0)}
          icon={Clock}
          color={stats?.pendingFollowUp ? 'text-amber-600' : 'text-gray-400'}
          sub={t('dashboard.pendingFollowUpSub')}
        />
        <KPICard
          label={t('dashboard.resolvedToday')}
          value={isLoading ? '—' : (stats?.resolvedToday ?? 0)}
          icon={CheckCircle}
          color="text-green-600"
          sub={t('dashboard.resolvedTodaySub')}
        />
      </div>

      {/* Status breakdown bar */}
      {stats && <StatusBar byStatus={stats.byStatus} />}

      {/* Day vs Night field operations */}
      <div className="mt-6">
        <WorkPeriodSection />
      </div>

      {/* Recent complaints + inspector summary */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* Recent complaints */}
        <div
          className="rounded-xl border bg-white p-6"
          style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>
              {t('dashboard.recentComplaints')}
            </h2>
            <button
              type="button"
              onClick={() => navigate(ROUTES.COMPLAINTS)}
              className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline transition-colors"
            >
              {t('dashboard.viewAll')}
            </button>
          </div>

          {isLoading ? (
            <p className="text-sm text-gray-400">{t('dashboard.loading')}</p>
          ) : !stats?.recent.length ? (
            <p className="text-sm text-gray-400">{t('dashboard.noComplaints')}</p>
          ) : (
            <div className="space-y-2">
              {stats.recent.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => navigate(complaintDetailPath(c.id))}
                  className="w-full text-left rounded-lg border px-3 py-2.5 transition-colors hover:bg-slate-50"
                  style={{ borderColor: 'var(--phc-border-subtle)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-mono font-semibold text-gray-700 shrink-0">
                        {c.complaintNumber}
                      </span>
                      <span className="text-xs text-gray-500 truncate">
                        {(isAr && c.pestTypeNameAr) ? c.pestTypeNameAr : c.pestTypeName}
                        {c.unitNumber ? ` · Unit ${c.unitNumber}` : ''}
                        {c.unitLocation ? ` / ${c.unitLocation}` : ''}
                      </span>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY_COLOR[c.severity] ?? 'text-gray-600 bg-gray-100'}`}>
                      {c.severity}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <StatusBadge status={c.status as ComplaintStatus} size="sm" />
                    <span className="text-xs text-gray-400">{fmt(c.createdAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quick links */}
        <div
          className="rounded-xl border bg-white p-6"
          style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
        >
          <h2 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--phc-text-secondary)' }}>
            <Users size={15} style={{ color: 'var(--phc-text-muted)' }} />
            {t('dashboard.quickActions')}
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              canCreate
                ? { label: t('dashboard.registerComplaint'), path: ROUTES.COMPLAINT_NEW, color: 'bg-blue-600 hover:bg-blue-700' }
                : null,
              { label: t('dashboard.viewAllComplaints'), path: ROUTES.COMPLAINTS,    color: 'bg-gray-700 hover:bg-gray-800' },
              { label: t('dashboard.fieldOpsAction'),   path: ROUTES.ASSIGNMENTS,   color: 'bg-indigo-600 hover:bg-indigo-700' },
              { label: t('dashboard.schedulingAction'), path: ROUTES.SCHEDULING,    color: 'bg-teal-600 hover:bg-teal-700' },
            ].filter(Boolean).map(({ label, path, color }) => (
              <button
                key={path}
                type="button"
                onClick={() => navigate(path)}
                className={`rounded-xl px-4 py-3.5 text-sm font-semibold text-white text-left shadow-sm transition-colors ${color}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Overdue alert */}
          {!isLoading && stats && stats.overdueCount > 0 && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="text-sm font-semibold text-red-700 flex items-center gap-2">
                <AlertTriangle size={14} />
                {t('dashboard.overdueAlert', { count: stats.overdueCount })}
              </p>
              <button
                type="button"
                onClick={() => navigate(ROUTES.ASSIGNMENTS)}
                className="mt-1 text-xs font-medium text-red-600 hover:underline"
              >
                {t('dashboard.goToFieldOps')}
              </button>
            </div>
          )}

          {!isLoading && stats && stats.pendingFollowUp > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-sm font-semibold text-amber-700 flex items-center gap-2">
                <Clock size={14} />
                {t('dashboard.pendingAlert', { count: stats.pendingFollowUp })}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
