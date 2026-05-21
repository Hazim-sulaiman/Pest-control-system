// =============================================================================
// Audit Log Page — apps/web/src/pages/admin/AuditLogPage.tsx
// =============================================================================

import { useState, useCallback }  from 'react'
import { useTranslation }         from 'react-i18next'
import { Search, X, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react'
import { PageHeader }   from '@/components/layout/PageHeader/PageHeader'
import { useAuditLog }  from '@/features/audit/hooks/useAuditLog'
import type { AuditListParams } from '@/features/audit/services/audit.service'
import type { AuditLogEntry }   from '@/features/audit/services/audit.service'

// ── Constants ─────────────────────────────────────────────────────────────────

const PAGE_SIZE = 25

const KNOWN_ACTIONS = [
  'approved', 'assigned', 'cancelled', 'closed', 'created',
  'password_changed', 'password_reset', 'postponed', 'returned',
  'scheduled', 'status_changed', 'submitted', 'unscheduled',
]

const ENTITY_TYPES = ['complaint', 'field_report', 'user']

/** Maps action strings to their i18n key paths */
const ACTION_LABEL_KEYS: Record<string, string> = {
  approved:         'auditLog.actionApproved',
  assigned:         'auditLog.actionAssigned',
  cancelled:        'auditLog.actionCancelled',
  closed:           'auditLog.actionClosed',
  created:          'auditLog.actionCreated',
  password_changed: 'auditLog.actionPasswordChanged',
  password_reset:   'auditLog.actionPasswordReset',
  postponed:        'auditLog.actionPostponed',
  returned:         'auditLog.actionReturned',
  scheduled:        'auditLog.actionScheduled',
  status_changed:   'auditLog.actionStatusChanged',
  submitted:        'auditLog.actionSubmitted',
  unscheduled:      'auditLog.actionUnscheduled',
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day:    '2-digit',
    month:  'short',
    year:   'numeric',
    hour:   '2-digit',
    minute: '2-digit',
  })
}

function actionBadgeClass(action: string): string {
  switch (action) {
    case 'created':          return 'bg-blue-50 text-blue-700'
    case 'approved':         return 'bg-emerald-50 text-emerald-700'
    case 'closed':
    case 'resolved':         return 'bg-gray-100 text-gray-600'
    case 'cancelled':        return 'bg-red-50 text-red-600'
    case 'assigned':         return 'bg-violet-50 text-violet-700'
    case 'password_changed':
    case 'password_reset':   return 'bg-amber-50 text-amber-700'
    case 'status_changed':   return 'bg-sky-50 text-sky-700'
    default:                 return 'bg-gray-50 text-gray-600'
  }
}

// ── JSON preview cell ─────────────────────────────────────────────────────────

function JsonPreview({ value }: { value: Record<string, unknown> | null }) {
  const [open, setOpen] = useState(false)

  if (!value || Object.keys(value).length === 0) {
    return <span className="text-gray-300">—</span>
  }

  const preview = Object.entries(value)
    .slice(0, 2)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join(', ')
  const hasMore = Object.keys(value).length > 2

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex max-w-[220px] items-center gap-1 rounded px-1.5 py-0.5 text-left text-xs text-gray-500 hover:bg-gray-100 focus:outline-none"
      >
        <span className="truncate font-mono">{preview}{hasMore ? '…' : ''}</span>
        <ChevronDown size={10} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-20 mt-1 max-h-48 w-72 overflow-auto rounded-lg border border-gray-200 bg-white p-3 shadow-lg">
          <pre className="whitespace-pre-wrap break-all font-mono text-xs text-gray-700">
            {JSON.stringify(value, null, 2)}
          </pre>
        </div>
      )}
    </div>
  )
}

// ── Pagination control ────────────────────────────────────────────────────────

function Pagination({
  page, totalPages, total, limit, onPage,
}: {
  page:       number
  totalPages: number
  total:      number
  limit:      number
  onPage:     (p: number) => void
}) {
  const { t }  = useTranslation()
  const from   = total === 0 ? 0 : (page - 1) * limit + 1
  const to     = Math.min(page * limit, total)

  return (
    <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
      <p className="text-xs text-gray-500">
        {total === 0
          ? t('auditLog.paginationNone')
          : `${from}–${to} of ${total.toLocaleString()}`}
      </p>
      <div className="flex items-center gap-1">
        <button
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="rounded p-1.5 text-gray-400 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="px-2 text-xs text-gray-600">
          {page} / {Math.max(totalPages, 1)}
        </span>
        <button
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          className="rounded p-1.5 text-gray-400 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}

// =============================================================================
// AuditLogPage
// =============================================================================

export function AuditLogPage() {
  const { t } = useTranslation()

  // ── Filter state ─────────────────────────────────────────────────────────────
  const [page,        setPage]        = useState(1)
  const [start,       setStart]       = useState('')
  const [end,         setEnd]         = useState('')
  const [action,      setAction]      = useState('')
  const [entityType,  setEntityType]  = useState('')
  const [actorSearch, setActorSearch] = useState('')

  const [params, setParams] = useState<AuditListParams>({
    page: 1, limit: PAGE_SIZE,
  })

  const applyFilters = useCallback(() => {
    const next: AuditListParams = { page: 1, limit: PAGE_SIZE }
    if (start)      next.start      = start
    if (end)        next.end        = end
    if (action)     next.action     = action
    if (entityType) next.entityType = entityType
    setParams(next)
    setPage(1)
  }, [start, end, action, entityType])

  function clearFilters() {
    setStart(''); setEnd(''); setAction(''); setEntityType(''); setActorSearch('')
    setParams({ page: 1, limit: PAGE_SIZE })
    setPage(1)
  }

  function handlePage(p: number) {
    setPage(p)
    setParams(prev => ({ ...prev, page: p }))
  }

  const hasFilters = start || end || action || entityType

  // ── Data ─────────────────────────────────────────────────────────────────────
  const { data, isLoading, isFetching } = useAuditLog(params)
  const rows: AuditLogEntry[] = data?.data ?? []
  const meta = data?.meta ?? { total: 0, page: 1, limit: PAGE_SIZE, totalPages: 0 }

  // Filter rows by actorSearch locally
  const displayed = actorSearch.trim()
    ? rows.filter(r =>
        r.actorName.toLowerCase().includes(actorSearch.toLowerCase()) ||
        r.actorEmail.toLowerCase().includes(actorSearch.toLowerCase())
      )
    : rows

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('auditLog.title')}
        description={t('auditLog.description')}
      />

      {/* ── Filters ─────────────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">

          {/* Date range */}
          <div className="flex items-center gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500">
                {t('auditLog.labelFrom')}
              </label>
              <input
                type="date"
                value={start}
                max={end || undefined}
                onChange={e => setStart(e.target.value)}
                className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <span className="mt-5 text-xs text-gray-400">{t('common.to')}</span>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500">
                {t('auditLog.labelTo')}
              </label>
              <input
                type="date"
                value={end}
                min={start || undefined}
                onChange={e => setEnd(e.target.value)}
                className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Action */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">
              {t('auditLog.labelAction')}
            </label>
            <select
              value={action}
              onChange={e => setAction(e.target.value)}
              className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">{t('auditLog.allActions')}</option>
              {KNOWN_ACTIONS.map(a => (
                <option key={a} value={a}>
                  {ACTION_LABEL_KEYS[a] ? t(ACTION_LABEL_KEYS[a]) : a}
                </option>
              ))}
            </select>
          </div>

          {/* Entity type */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">
              {t('auditLog.labelEntityType')}
            </label>
            <select
              value={entityType}
              onChange={e => setEntityType(e.target.value)}
              className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">{t('auditLog.allTypes')}</option>
              {ENTITY_TYPES.map(type => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>

          {/* Actor search (client-side) */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">
              {t('auditLog.labelActor')}
            </label>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder={t('auditLog.actorPlaceholder')}
                value={actorSearch}
                onChange={e => setActorSearch(e.target.value)}
                className="rounded-lg border border-gray-200 py-1.5 pl-7 pr-3 text-xs text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center gap-2 pb-0.5">
            <button
              onClick={applyFilters}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
            >
              {t('auditLog.apply')}
            </button>
            {hasFilters && (
              <button
                onClick={clearFilters}
                className="flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-500 hover:bg-gray-50 transition-colors"
              >
                <X size={11} />
                {t('auditLog.clear')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Table ───────────────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        {/* Loading bar */}
        {isFetching && (
          <div className="h-0.5 w-full overflow-hidden rounded-t-xl bg-gray-100">
            <div className="h-full w-1/3 animate-[shimmer_1s_ease-in-out_infinite] bg-blue-500" />
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-gray-100 bg-gray-50">
              <tr>
                <th className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('auditLog.colDate')}</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('auditLog.colActor')}</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('auditLog.colAction')}</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('auditLog.colEntityType')}</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('auditLog.colEntity')}</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-gray-500">{t('auditLog.colChanges')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {isLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="px-4 py-3">
                        <div className="h-4 animate-pulse rounded bg-gray-100" style={{ width: `${60 + (j * 13) % 40}%` }} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-gray-400">
                    {t('auditLog.noEntries')}
                  </td>
                </tr>
              ) : (
                displayed.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/60 transition-colors">
                    {/* Date */}
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500">
                      {fmtDate(row.occurredAt)}
                    </td>

                    {/* Actor */}
                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-gray-800">{row.actorName}</div>
                      <div className="text-xs text-gray-400">{row.actorEmail}</div>
                    </td>

                    {/* Action */}
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${actionBadgeClass(row.action)}`}>
                        {ACTION_LABEL_KEYS[row.action] ? t(ACTION_LABEL_KEYS[row.action]) : row.action}
                      </span>
                    </td>

                    {/* Entity type */}
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-600">
                      {row.entityType}
                    </td>

                    {/* Entity label / ID */}
                    <td className="px-4 py-3">
                      {row.entityLabel ? (
                        <>
                          <div className="text-xs font-medium text-gray-700">{row.entityLabel}</div>
                          <div className="font-mono text-xs text-gray-400">{row.entityId.slice(0, 8)}…</div>
                        </>
                      ) : (
                        <div className="font-mono text-xs text-gray-500">{row.entityId.slice(0, 8)}…</div>
                      )}
                    </td>

                    {/* Changes (newValues preferred; fall back to oldValues) */}
                    <td className="px-4 py-3">
                      <JsonPreview value={row.newValues ?? row.oldValues} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          totalPages={meta.totalPages}
          total={meta.total}
          limit={meta.limit}
          onPage={handlePage}
        />
      </div>
    </div>
  )
}
