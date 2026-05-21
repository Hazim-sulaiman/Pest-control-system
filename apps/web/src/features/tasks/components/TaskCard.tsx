// =============================================================================
// TaskCard — apps/web/src/features/tasks/components/TaskCard.tsx
//
// A compact card for the inspector My Tasks dashboard.
// Shows: complaint number, pest type, location, complainant, severity.
// Actions: Call (tel: link), Start Inspection (ASSIGNED→IN_PROGRESS), Open.
// =============================================================================

import { useState }             from 'react'
import { useNavigate }          from 'react-router-dom'
import { useQueryClient }       from '@tanstack/react-query'
import { Phone, ExternalLink, AlertTriangle, Play } from 'lucide-react'
import { useTranslation }       from 'react-i18next'
import { useLocalized }         from '@/lib/i18n/localized'
import { apiClient }            from '@/lib/api/client'
import type { MyTask }          from '../hooks/useMyTasks'
import { complaintDetailPath }  from '@/constants/routes'

// ── Severity badge colours ────────────────────────────────────────────────────
const SEVERITY_CLASS: Record<string, string> = {
  CRITICAL: 'bg-red-100    text-red-800    border-red-200',
  HIGH:     'bg-orange-100 text-orange-800 border-orange-200',
  MEDIUM:   'bg-yellow-100 text-yellow-800 border-yellow-200',
  LOW:      'bg-green-100  text-green-800  border-green-200',
}

interface TaskCardProps {
  task:       MyTask
  isOverdue?: boolean
}

export function TaskCard({ task, isOverdue = false }: TaskCardProps) {
  const navigate     = useNavigate()
  const queryClient  = useQueryClient()
  const { t }        = useTranslation()
  const { name }     = useLocalized()
  const [starting, setStarting] = useState(false)
  const [started,  setStarted]  = useState(false)

  // Prefer unit-based location label over raw address
  const locationLine = task.unitNumber
    ? [task.unitNumber, task.unitLocation].filter(Boolean).join(' — ')
    : task.address
    ? [task.address.streetAddress, task.address.district.name].filter(Boolean).join(', ')
    : '—'

  // "Start Inspection" — PATCH existing status endpoint, ASSIGNED → IN_PROGRESS
  async function handleStart() {
    if (starting || started) return
    setStarting(true)
    try {
      await apiClient.patch(`/api/complaints/${task.id}/status`, {
        status: 'IN_PROGRESS',
      })
      setStarted(true)
      // Refresh the My Tasks list so the card moves out of the ASSIGNED buckets
      void queryClient.invalidateQueries({ queryKey: ['my-tasks'] })
    } catch {
      // Silently reset — the card stays, inspector can retry
      setStarting(false)
    }
  }

  return (
    <div
      className={`rounded-xl border bg-white p-4 shadow-sm flex flex-col gap-3 ${
        isOverdue ? 'border-red-200' : 'border-gray-200'
      }`}
    >
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {/* Complaint number + badges */}
          <div className="flex items-center gap-1.5 flex-wrap mb-1">
            <span className="font-mono text-xs font-semibold text-gray-400">
              {task.complaintNumber}
            </span>

            {isOverdue && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                <AlertTriangle size={10} />
                {t('taskCard.overdue')}
              </span>
            )}

            {task.isUrgent && (
              <span className="text-xs font-medium text-orange-700 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200">
                {t('taskCard.urgent')}
              </span>
            )}
          </div>

          <p className="text-sm font-semibold text-gray-900 truncate">{name(task.pestType)}</p>
          <p className="text-xs text-gray-500 mt-0.5 truncate">{locationLine}</p>
        </div>

        {/* Severity badge */}
        <span
          className={`shrink-0 text-xs font-medium px-2 py-1 rounded-md border ${
            SEVERITY_CLASS[task.severity] ?? SEVERITY_CLASS.LOW
          }`}
        >
          {task.severity}
        </span>
      </div>

      {/* ── Complainant ──────────────────────────────────────────────────── */}
      {task.complainant ? (
        <div className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2 text-xs">
          <p className="font-medium text-gray-800">{task.complainant.fullName}</p>
          <p className="text-gray-600 mt-0.5">{task.complainant.phoneNumber}</p>
        </div>
      ) : (
        <div className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2 text-xs text-gray-400">
          {t('taskCard.anonymous')}
        </div>
      )}

      {/* ── Scheduled date ───────────────────────────────────────────────── */}
      {task.scheduledDate && (
        <p className="text-xs text-gray-400">
          {t('taskCard.scheduledLabel')}{' '}
          <span className={isOverdue ? 'text-red-600 font-medium' : 'text-gray-600'}>
            {new Date(task.scheduledDate).toLocaleDateString(undefined, {
              weekday: 'short', month: 'short', day: 'numeric',
            })}
          </span>
        </p>
      )}

      {/* ── Inspection state row ─────────────────────────────────────────── */}
      {task.status === 'IN_PROGRESS' ? (
        /* Already started — show persistent badge (no button) */
        <div className="flex items-center gap-1.5 rounded-md bg-teal-50 border border-teal-200 px-3 py-2 text-xs font-medium text-teal-700">
          <span className="text-sm">🟢</span>
          {t('taskCard.inProgress')}
        </div>
      ) : task.status === 'ASSIGNED' ? (
        /* Not yet started — show Start button; optimistically show badge after click */
        started ? (
          <div className="flex items-center gap-1.5 rounded-md bg-teal-50 border border-teal-200 px-3 py-2 text-xs font-medium text-teal-700">
            <span className="text-sm">🟢</span>
            {t('taskCard.inProgress')}
          </div>
        ) : (
          <button
            onClick={handleStart}
            disabled={starting}
            className="flex items-center justify-center gap-1.5 rounded-md bg-teal-600 px-3 py-2 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            <Play size={12} fill="currentColor" />
            {starting ? t('taskCard.starting') : t('taskCard.startInspection')}
          </button>
        )
      ) : null}

      {/* ── Bottom actions ────────────────────────────────────────────────── */}
      <div className="flex gap-2 mt-auto pt-1">
        {/* Call — tel: link, no JS needed */}
        {task.complainant?.phoneNumber ? (
          <a
            href={`tel:${task.complainant.phoneNumber}`}
            className="flex items-center justify-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <Phone size={13} />
            {t('taskCard.call')}
          </a>
        ) : (
          <span className="flex items-center justify-center gap-1.5 rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-300 cursor-not-allowed">
            <Phone size={13} />
            {t('taskCard.call')}
          </span>
        )}

        {/* Open — navigate to existing complaint detail page */}
        <button
          onClick={() => navigate(complaintDetailPath(task.id))}
          className="flex-1 flex items-center justify-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 transition-colors"
        >
          <ExternalLink size={13} />
          {t('taskCard.open')}
        </button>
      </div>
    </div>
  )
}
