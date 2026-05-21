import { useState }              from 'react'
import { useNavigate }           from 'react-router-dom'
import { useTranslation }        from 'react-i18next'
import { useLocalized }          from '@/lib/i18n/localized'
import {
  ChevronDown, ChevronRight, ExternalLink,
  UserCheck, AlertTriangle, Clock, CalendarCheck,
} from 'lucide-react'
import { toast }               from 'sonner'
import { PageHeader }          from '@/components/layout/PageHeader/PageHeader'
import { StatusBadge }         from '@/components/ui/StatusBadge/StatusBadge'
import { useComplaints, useAssignComplaint } from '@/features/complaints/hooks/useComplaints'
import { useInspectors }       from '@/features/ref/hooks/useRefData'
import { complaintDetailPath } from '@/constants/routes'
import type { Complaint, ComplaintStatus } from '@/types/domain.types'
import { clsx }                from 'clsx'

// Statuses considered "active" / open
const ACTIVE_STATUSES: ComplaintStatus[] = [
  'NEW', 'ASSIGNED', 'PENDING_FOLLOW_UP', 'POSTPONED',
]

const SEVERITY_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }

function isOverdue(complaint: Complaint): boolean {
  if (!complaint.actionDate) return false
  return new Date(complaint.actionDate) < new Date(new Date().toDateString())
}

function isToday(complaint: Complaint): boolean {
  if (!complaint.actionDate) return false
  return new Date(complaint.actionDate).toDateString() === new Date().toDateString()
}

// ── Reassign inline control ───────────────────────────────────────────────────

function ReassignControl({
  complaintId,
  currentInspectorId,
  inspectors,
}: {
  complaintId:        string
  currentInspectorId: string | null
  inspectors:         { id: string; fullName: string; fullNameAr?: string | null }[]
}) {
  const { t }              = useTranslation()
  const { userName }       = useLocalized()
  const [open, setOpen]    = useState(false)
  const [selected, setSelected] = useState('')
  const assign             = useAssignComplaint()

  function submit() {
    if (!selected) return
    assign.mutate(
      { id: complaintId, inspectorId: selected },
      {
        onSuccess: () => { setOpen(false); setSelected('') },
        onError:   () => toast.error(t('fieldOps.failedReassign')),
      },
    )
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-xs text-brand-600 hover:underline"
      >
        {t('fieldOps.reassign')}
      </button>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <select
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        className="rounded border border-gray-300 px-1 py-0.5 text-xs"
        autoFocus
      >
        <option value="">{t('fieldOps.pickInspector')}</option>
        {inspectors
          .filter((i) => i.id !== currentInspectorId)
          .map((i) => (
            <option key={i.id} value={i.id}>{userName(i)}</option>
          ))}
      </select>
      <button
        onClick={submit}
        disabled={!selected || assign.isPending}
        className="rounded bg-brand-600 px-2 py-0.5 text-xs text-white disabled:opacity-50"
      >
        {t('fieldOps.save')}
      </button>
      <button onClick={() => setOpen(false)} className="text-xs text-gray-400 hover:text-gray-600">
        ✕
      </button>
    </div>
  )
}

// ── Per-inspector complaint table ─────────────────────────────────────────────

function InspectorComplaintTable({
  complaints,
  inspectors,
}: {
  complaints: Complaint[]
  inspectors: { id: string; fullName: string; fullNameAr?: string | null }[]
}) {
  const { t }        = useTranslation()
  const navigate     = useNavigate()

  const sorted = [...complaints].sort(
    (a, b) =>
      (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9),
  )

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
            <th className="px-4 py-2">{t('fieldOps.colComplaint')}</th>
            <th className="px-4 py-2">{t('fieldOps.colUnit')}</th>
            <th className="px-4 py-2">{t('fieldOps.colSection')}</th>
            <th className="px-4 py-2">{t('fieldOps.colStatus')}</th>
            <th className="px-4 py-2">{t('fieldOps.colSeverity')}</th>
            <th className="px-4 py-2">{t('fieldOps.colActionDate')}</th>
            <th className="px-4 py-2">{t('fieldOps.colActions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {sorted.map((c) => {
            const overdue = isOverdue(c)
            return (
              <tr key={c.id} className="hover:bg-gray-50">
                <td className="px-4 py-2 font-mono text-xs text-gray-500">{c.complaintNumber}</td>
                <td className="px-4 py-2 text-gray-900">
                  {c.unitNumber ?? c.unit?.name ?? '—'}
                </td>
                <td className="px-4 py-2 text-gray-700">{c.unitLocation ?? '—'}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={c.status} size="sm" />
                </td>
                <td className="px-4 py-2">
                  <span className={clsx(
                    'rounded-full px-2 py-0.5 text-xs font-medium',
                    c.severity === 'CRITICAL' && 'bg-red-100 text-red-700',
                    c.severity === 'HIGH'     && 'bg-orange-100 text-orange-700',
                    c.severity === 'MEDIUM'   && 'bg-yellow-100 text-yellow-700',
                    c.severity === 'LOW'      && 'bg-green-100 text-green-700',
                  )}>
                    {c.severity}
                  </span>
                </td>
                <td className={clsx('px-4 py-2 text-xs', overdue ? 'font-medium text-red-600' : 'text-gray-500')}>
                  {c.actionDate
                    ? new Date(c.actionDate).toLocaleDateString()
                    : '—'}
                  {overdue && ' ⚠'}
                </td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => navigate(complaintDetailPath(c.id))}
                      className="flex items-center gap-1 text-xs text-brand-600 hover:underline"
                    >
                      <ExternalLink size={12} />
                      {t('fieldOps.open')}
                    </button>
                    <ReassignControl
                      complaintId={c.id}
                      currentInspectorId={c.assignedToUser?.id ?? null}
                      inspectors={inspectors}
                    />
                    {c.status === 'PENDING_FOLLOW_UP' && (
                      <button
                        onClick={() => navigate(complaintDetailPath(c.id))}
                        className="text-xs text-amber-600 hover:underline"
                      >
                        {t('fieldOps.submitFollowUp')}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Inspector card ────────────────────────────────────────────────────────────

function InspectorCard({
  inspector,
  complaints,
  allInspectors,
}: {
  inspector:     { id: string; fullName: string; fullNameAr?: string | null }
  complaints:    Complaint[]
  allInspectors: { id: string; fullName: string; fullNameAr?: string | null }[]
}) {
  const { t }        = useTranslation()
  const { userName } = useLocalized()
  const [expanded, setExpanded] = useState(false)

  const overdue         = complaints.filter(isOverdue).length
  const pendingFollowUp = complaints.filter((c) => c.status === 'PENDING_FOLLOW_UP').length
  const todayCount      = complaints.filter(isToday).length

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      {/* Card header */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-brand-700 font-semibold text-sm">
            {inspector.fullName.charAt(0)}
          </div>
          <div className="text-left">
            <p className="font-medium text-gray-900">{userName(inspector)}</p>
            <p className="text-xs text-gray-500">{t('fieldOps.healthInspector')}</p>
          </div>
        </div>

        {/* Summary badges */}
        <div className="flex items-center gap-4">
          <Stat icon={<UserCheck size={14} />} label={t('fieldOps.statOpen')} value={complaints.length} />
          {overdue > 0 && (
            <Stat icon={<AlertTriangle size={14} className="text-red-500" />} label={t('fieldOps.statOverdue')} value={overdue} highlight />
          )}
          {pendingFollowUp > 0 && (
            <Stat icon={<Clock size={14} className="text-amber-500" />} label={t('fieldOps.statFollowUp')} value={pendingFollowUp} />
          )}
          {todayCount > 0 && (
            <Stat icon={<CalendarCheck size={14} className="text-emerald-500" />} label={t('fieldOps.statToday')} value={todayCount} />
          )}
          <span className="ml-2 text-gray-400">
            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>
        </div>
      </button>

      {/* Expandable complaint table */}
      {expanded && (
        <div className="border-t border-gray-100">
          {complaints.length === 0 ? (
            <p className="px-5 py-4 text-sm text-gray-400">{t('fieldOps.noActiveComplaints')}</p>
          ) : (
            <InspectorComplaintTable complaints={complaints} inspectors={allInspectors} />
          )}
        </div>
      )}
    </div>
  )
}

function Stat({
  icon, label, value, highlight,
}: {
  icon:       React.ReactNode
  label:      string
  value:      number
  highlight?: boolean
}) {
  return (
    <div className={clsx('flex flex-col items-center', highlight && 'text-red-600')}>
      <div className="flex items-center gap-1 text-xs text-gray-500">{icon}{label}</div>
      <span className={clsx('text-sm font-semibold', highlight ? 'text-red-600' : 'text-gray-900')}>
        {value}
      </span>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export function AssignmentBoardPage() {
  const { t } = useTranslation()

  const { data: inspectorList, isLoading: loadingInspectors, isFetching: fetchingInspectors } = useInspectors()
  const { data: complaintsData, isLoading: loadingComplaints, isFetching: fetchingComplaints } = useComplaints({
    page: 1, limit: 100,
  })

  const isLoading = (loadingInspectors && fetchingInspectors) || (loadingComplaints && fetchingComplaints)

  // Filter to active statuses only
  const activeComplaints = (complaintsData?.data ?? []).filter(
    (c) => ACTIVE_STATUSES.includes(c.status),
  )

  // Group by assigned inspector
  const byInspector = new Map<string, Complaint[]>()
  const unassigned:  Complaint[] = []

  for (const c of activeComplaints) {
    if (!c.assignedToUser) {
      unassigned.push(c)
    } else {
      const key = c.assignedToUser.id
      if (!byInspector.has(key)) byInspector.set(key, [])
      byInspector.get(key)!.push(c)
    }
  }

  const inspectors = inspectorList ?? []

  // Global summary
  const totalOverdue = activeComplaints.filter(isOverdue).length
  const totalPending = activeComplaints.filter((c) => c.status === 'PENDING_FOLLOW_UP').length

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('fieldOps.title')}
        description={t('fieldOps.description')}
      />

      {/* Global summary bar */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: t('fieldOps.activeComplaints'), value: activeComplaints.length, color: 'text-gray-900' },
          { label: t('fieldOps.unassigned'),       value: unassigned.length,       color: unassigned.length > 0 ? 'text-amber-600' : 'text-gray-900' },
          { label: t('fieldOps.overdue'),          value: totalOverdue,            color: totalOverdue > 0 ? 'text-red-600' : 'text-gray-900' },
          { label: t('fieldOps.pendingFollowUp'),  value: totalPending,            color: totalPending > 0 ? 'text-amber-600' : 'text-gray-900' },
        ].map(({ label, value, color }) => (
          <div key={label} className="rounded-xl border border-gray-200 bg-white px-5 py-4 shadow-sm">
            <p className="text-xs text-gray-500">{label}</p>
            <p className={clsx('mt-1 text-2xl font-bold', color)}>{value}</p>
          </div>
        ))}
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-gray-200 bg-white py-16 text-center text-sm text-gray-400 shadow-sm">
          {t('fieldOps.loading')}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Unassigned complaints */}
          {unassigned.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 overflow-hidden shadow-sm">
              <div className="flex items-center gap-2 px-5 py-3 border-b border-amber-100">
                <AlertTriangle size={15} className="text-amber-600" />
                <span className="font-medium text-amber-800">
                  {t('fieldOps.unassignedCount', { count: unassigned.length })}
                </span>
              </div>
              <InspectorComplaintTable complaints={unassigned} inspectors={inspectors} />
            </div>
          )}

          {/* Per-inspector cards */}
          {inspectors.map((inspector) => {
            const complaints = byInspector.get(inspector.id) ?? []
            return (
              <InspectorCard
                key={inspector.id}
                inspector={inspector}
                complaints={complaints}
                allInspectors={inspectors}
              />
            )
          })}

          {inspectors.length === 0 && unassigned.length === 0 && (
            <div className="rounded-xl border border-gray-200 bg-white py-16 text-center text-sm text-gray-400 shadow-sm">
              {t('fieldOps.noData')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
