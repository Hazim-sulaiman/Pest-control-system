// =============================================================================
// SchedulingPage — week/day calendar with inspector rows, drag-drop scheduling,
// conflict warnings, and an unscheduled complaints tray.
// =============================================================================

import { useState, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { format, addWeeks, subWeeks, addDays, startOfWeek, parseISO, isToday } from 'date-fns'
import {
  ChevronLeft, ChevronRight, Clock, AlertTriangle,
  X, Loader2, CalendarDays, RefreshCw, User,
  Bug, ZapOff, GripVertical, PlusCircle, Trash2, Settings,
} from 'lucide-react'
import { clsx } from 'clsx'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader/PageHeader'
import { usePermission } from '@/hooks/usePermission'
import { useDistricts } from '@/features/ref/hooks/useRefData'
import { useLocalized } from '@/lib/i18n/localized'
import {
  useCalendar,
  useScheduleComplaint,
  useRescheduleComplaint,
  useUnscheduleComplaint,
  useInspectorUnavailability,
  useCreateUnavailability,
  useDeleteUnavailability,
} from '@/features/scheduling/hooks/useScheduling'
import { schedulingService } from '@/features/scheduling/services/scheduling.service'
import type {
  CalendarInspector,
  ScheduledComplaint,
  UnscheduledComplaint,
  DragPayload,
  TimeWindow,
  ScheduleConflict,
} from '@/features/scheduling/types'
import { ROUTES } from '@/constants/routes'

// ── Constants ─────────────────────────────────────────────────────────────────

const TIME_WINDOWS: TimeWindow[] = ['AM', 'PM', 'FULL_DAY']

const SEVERITY_DOT: Record<string, string> = {
  LOW:      'bg-blue-400',
  MEDIUM:   'bg-amber-400',
  HIGH:     'bg-orange-500',
  CRITICAL: 'bg-red-600',
}

const REASON_LABEL_KEYS: Record<string, string> = {
  leave:    'scheduling.reasonLeave',
  training: 'scheduling.reasonTraining',
  sick:     'scheduling.reasonSick',
  other:    'scheduling.reasonOther',
}

// ── Utility ───────────────────────────────────────────────────────────────────

function weekDays(anchor: Date): Date[] {
  const start = startOfWeek(anchor, { weekStartsOn: 0 })
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

function isoDate(d: Date) {
  return format(d, 'yyyy-MM-dd')
}

// ── Conflict Modal ─────────────────────────────────────────────────────────────

interface ConflictModalProps {
  conflicts:   ScheduleConflict[]
  onForce:     () => void
  onCancel:    () => void
  isForcing:   boolean
}

function ConflictModal({ conflicts, onForce, onCancel, isForcing }: ConflictModalProps) {
  const { t } = useTranslation()
  const errors   = conflicts.filter(c => c.severity === 'ERROR')
  const warnings = conflicts.filter(c => c.severity === 'WARNING')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-full max-w-md rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b p-4">
          <div className="flex items-center gap-2 text-amber-600">
            <AlertTriangle size={18} />
            <span className="font-semibold text-sm">{t('scheduling.conflictTitle')}</span>
          </div>
          <button onClick={onCancel} className="rounded p-1 hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>

        <div className="p-4 space-y-2 max-h-72 overflow-y-auto">
          {errors.map(c => (
            <div key={c.code} className="flex items-start gap-2 rounded-lg bg-red-50 p-3">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-500" />
              <div>
                <p className="text-xs font-semibold text-red-700">{c.code.replace(/_/g, ' ')}</p>
                <p className="text-xs text-red-600 mt-0.5">{c.message}</p>
              </div>
            </div>
          ))}
          {warnings.map(c => (
            <div key={c.code} className="flex items-start gap-2 rounded-lg bg-amber-50 p-3">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" />
              <div>
                <p className="text-xs font-semibold text-amber-700">{c.code.replace(/_/g, ' ')}</p>
                <p className="text-xs text-amber-600 mt-0.5">{c.message}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t p-4 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            {t('common.cancel')}
          </button>
          {errors.length === 0 ? (
            <button
              onClick={onForce}
              disabled={isForcing}
              className="rounded-md bg-amber-600 px-4 py-2 text-sm text-white hover:bg-amber-700 disabled:opacity-50 flex items-center gap-2"
            >
              {isForcing && <Loader2 size={14} className="animate-spin" />}
              {t('scheduling.scheduleAnyway')}
            </button>
          ) : (
            <button
              onClick={onForce}
              disabled={isForcing}
              className="rounded-md bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
            >
              {isForcing && <Loader2 size={14} className="animate-spin" />}
              {t('scheduling.overrideSchedule')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Unavailability Modal ───────────────────────────────────────────────────────

interface UnavailabilityModalProps {
  inspector: { id: string; fullName: string }
  onClose:   () => void
}

function UnavailabilityModal({ inspector, onClose }: UnavailabilityModalProps) {
  const { t }       = useTranslation()
  const { userName } = useLocalized()
  const [date, setDate]     = useState('')
  const [reason, setReason] = useState<'leave' | 'training' | 'sick' | 'other'>('leave')
  const [notes, setNotes]   = useState('')

  const { data, isLoading } = useInspectorUnavailability(inspector.id)
  const createMut = useCreateUnavailability()
  const deleteMut = useDeleteUnavailability(inspector.id)

  const handleAdd = () => {
    if (!date) { toast.error(t('scheduling.pleaseSelectDate')); return }
    createMut.mutate(
      { inspectorId: inspector.id, unavailableDate: date, reason, notes: notes || undefined },
      { onSuccess: () => { setDate(''); setNotes('') } },
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-full max-w-md rounded-xl bg-white shadow-xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b p-4 shrink-0">
          <div>
            <p className="text-sm font-semibold text-gray-900">{t('scheduling.manageUnavailability')}</p>
            <p className="text-xs text-gray-500 mt-0.5">{userName(inspector)}</p>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>

        {/* Add new */}
        <div className="border-b p-4 space-y-3 shrink-0 bg-gray-50">
          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            {t('scheduling.addUnavailableDate')}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">{t('scheduling.labelDate')}</label>
              <input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                min={format(new Date(), 'yyyy-MM-dd')}
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">{t('scheduling.labelReason')}</label>
              <select
                value={reason}
                onChange={e => setReason(e.target.value as typeof reason)}
                className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
              >
                {Object.entries(REASON_LABEL_KEYS).map(([v, key]) => (
                  <option key={v} value={v}>{t(key)}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">{t('scheduling.labelNotes')}</label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              maxLength={500}
              className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <button
            onClick={handleAdd}
            disabled={createMut.isPending || !date}
            className="flex items-center gap-2 rounded-md bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50 transition-colors"
          >
            {createMut.isPending
              ? <Loader2 size={12} className="animate-spin" />
              : <PlusCircle size={12} />
            }
            {t('scheduling.addDate')}
          </button>
        </div>

        {/* Existing records */}
        <div className="flex-1 overflow-y-auto p-4">
          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-3">
            {t('scheduling.upcomingUnavailability')}
          </p>

          {isLoading && (
            <div className="flex justify-center py-6">
              <Loader2 size={18} className="animate-spin text-gray-300" />
            </div>
          )}

          {!isLoading && data?.records.length === 0 && (
            <div className="flex flex-col items-center py-8 text-center">
              <CalendarDays size={24} className="text-gray-200 mb-2" />
              <p className="text-xs text-gray-400">{t('scheduling.noUnavailability')}</p>
            </div>
          )}

          <div className="space-y-2">
            {data?.records.map(r => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-lg border border-gray-100 bg-white p-3"
              >
                <div>
                  <p className="text-xs font-semibold text-gray-800">
                    {format(parseISO(r.unavailableDate), 'EEE, MMM d, yyyy')}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                      {t(REASON_LABEL_KEYS[r.reason ?? 'other'] ?? 'scheduling.reasonOther')}
                    </span>
                    {r.notes && (
                      <span className="text-[10px] text-gray-400 truncate max-w-[140px]">{r.notes}</span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => deleteMut.mutate(r.id)}
                  disabled={deleteMut.isPending}
                  className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors disabled:opacity-50"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t p-4 shrink-0 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            {t('scheduling.done')}
          </button>
        </div>
      </div>
    </div>
  )
}


// ── Complaint Card ─────────────────────────────────────────────────────────────

interface ComplaintCardProps {
  complaint:     ScheduledComplaint | UnscheduledComplaint
  canManage:     boolean
  onDragStart:   (payload: DragPayload) => void
  onUnschedule?: (id: string) => void
  compact?:      boolean
}

function ComplaintCard({ complaint, canManage, onDragStart, onUnschedule, compact }: ComplaintCardProps) {
  const { t }    = useTranslation()
  const { name } = useLocalized()
  const scheduled = 'scheduledDate' in complaint
  const navigate  = useNavigate()

  const payload: DragPayload = {
    complaintId:     complaint.id,
    complaintNumber: complaint.complaintNumber,
    severity:        complaint.severity,
    fromDate:        scheduled ? (complaint as ScheduledComplaint).scheduledDate : null,
    fromTimeWindow:  scheduled ? (complaint as ScheduledComplaint).scheduledTimeWindow : null,
    fromInspectorId: complaint.assignedToUser?.id ?? null,
  }

  return (
    <div
      draggable={canManage}
      onDragStart={canManage ? (e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('application/json', JSON.stringify(payload))
        onDragStart(payload)
      } : undefined}
      className={clsx(
        'group relative rounded-md border bg-white p-2 shadow-sm transition-all',
        'hover:shadow-md cursor-pointer select-none',
        canManage && 'hover:border-brand-400',
        complaint.isUrgent && 'border-l-2 border-l-red-500',
        compact ? 'text-[10px]' : 'text-xs',
      )}
      onClick={() => navigate(ROUTES.COMPLAINT_DETAIL.replace(':id', complaint.id))}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {canManage && (
            <GripVertical size={10} className="shrink-0 text-gray-300 group-hover:text-gray-400" />
          )}
          <span className={clsx('h-2 w-2 rounded-full shrink-0', SEVERITY_DOT[complaint.severity])} />
          <span className="font-mono font-semibold text-gray-700 truncate">
            {complaint.complaintNumber}
          </span>
          {complaint.isUrgent && (
            <span className="shrink-0 rounded bg-red-100 px-1 py-0.5 text-[9px] font-bold text-red-600">
              {t('scheduling.urgent')}
            </span>
          )}
        </div>

        {onUnschedule && canManage && (
          <button
            className="hidden group-hover:flex shrink-0 rounded p-0.5 text-gray-400 hover:bg-red-50 hover:text-red-500"
            onClick={(e) => { e.stopPropagation(); onUnschedule(complaint.id) }}
          >
            <X size={10} />
          </button>
        )}
      </div>

      {!compact && (
        <div className="mt-1 flex items-center gap-1 text-gray-400 truncate">
          <Bug size={9} />
          <span className="truncate">{name(complaint.pestType)}</span>
        </div>
      )}
    </div>
  )
}

// ── Drop Cell ─────────────────────────────────────────────────────────────────

interface DropCellProps {
  inspectorId:  string
  date:         Date
  timeWindow:   TimeWindow
  complaints:   ScheduledComplaint[]
  canManage:    boolean
  isOver:       boolean
  onDragEnter:  (inspectorId: string, date: Date, tw: TimeWindow) => void
  onDragLeave:  () => void
  onDrop:       (inspectorId: string, date: Date, tw: TimeWindow) => void
  onDragStart:  (payload: DragPayload) => void
  onUnschedule: (id: string) => void
}

function DropCell({
  inspectorId, date, timeWindow, complaints, canManage,
  isOver, onDragEnter, onDragLeave, onDrop, onDragStart, onUnschedule,
}: DropCellProps) {
  const { t } = useTranslation()
  return (
    <div
      className={clsx(
        'min-h-[72px] rounded-md border-2 border-dashed p-1 transition-colors',
        isOver
          ? 'border-brand-400 bg-brand-50'
          : 'border-gray-100 hover:border-gray-200',
      )}
      onDragOver={canManage ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move' } : undefined}
      onDragEnter={canManage ? () => onDragEnter(inspectorId, date, timeWindow) : undefined}
      onDragLeave={canManage ? onDragLeave : undefined}
      onDrop={canManage ? (e) => {
        e.preventDefault()
        onDrop(inspectorId, date, timeWindow)
      } : undefined}
    >
      <div className="space-y-1">
        {complaints.map(c => (
          <ComplaintCard
            key={c.id}
            complaint={c}
            canManage={canManage}
            onDragStart={onDragStart}
            onUnschedule={onUnschedule}
            compact
          />
        ))}
      </div>
      {complaints.length === 0 && isOver && (
        <div className="flex items-center justify-center h-10">
          <p className="text-[10px] text-brand-400 font-medium">{t('scheduling.dropHere')}</p>
        </div>
      )}
    </div>
  )
}

// ── Inspector Row ─────────────────────────────────────────────────────────────

interface InspectorRowProps {
  inspector:              CalendarInspector
  days:                   Date[]
  canManage:              boolean
  overCell:               { inspectorId: string; date: string; timeWindow: TimeWindow } | null
  onDragEnter:            (inspectorId: string, date: Date, tw: TimeWindow) => void
  onDragLeave:            () => void
  onDrop:                 (inspectorId: string, date: Date, tw: TimeWindow) => void
  onDragStart:            (payload: DragPayload) => void
  onUnschedule:           (id: string) => void
  onManageUnavailability: (inspector: { id: string; fullName: string }) => void
}

function InspectorRow({
  inspector, days, canManage, overCell,
  onDragEnter, onDragLeave, onDrop, onDragStart, onUnschedule,
  onManageUnavailability,
}: InspectorRowProps) {
  const { t }       = useTranslation()
  const { userName } = useLocalized()

  const unavailSet = new Set(
    inspector.unavailabilities.map(u =>
      format(parseISO(u.unavailableDate), 'yyyy-MM-dd')
    )
  )

  const weekCount = inspector.complaints.length

  return (
    <div className="flex border-b last:border-b-0">
      {/* Inspector info column */}
      <div className="w-40 shrink-0 border-r p-3 bg-gray-50 group/inspector">
        <div className="flex items-start justify-between gap-1">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-full bg-brand-100 flex items-center justify-center shrink-0">
              <User size={14} className="text-brand-600" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-800 truncate">{userName(inspector)}</p>
              {inspector.district && (
                <p className="text-[10px] text-gray-400 truncate">{inspector.district.name}</p>
              )}
            </div>
          </div>
          {canManage && (
            <button
              onClick={() => onManageUnavailability({ id: inspector.id, fullName: inspector.fullName })}
              className="shrink-0 opacity-0 group-hover/inspector:opacity-100 rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-600 transition-all"
            >
              <Settings size={11} />
            </button>
          )}
        </div>
        <div className="mt-2 flex items-center gap-1">
          <CalendarDays size={10} className="text-gray-400" />
          <span className="text-[10px] text-gray-500">
            {t('scheduling.thisWeek', { count: weekCount })}
          </span>
        </div>
        {inspector.unavailabilities.length > 0 && (
          <div className="mt-1 flex items-center gap-1">
            <ZapOff size={10} className="text-red-400" />
            <span className="text-[10px] text-red-400">
              {t('scheduling.daysOff', { count: inspector.unavailabilities.length })}
            </span>
          </div>
        )}
      </div>

      {/* Day columns */}
      <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
        {days.map(day => {
          const dateStr    = isoDate(day)
          const isUnavail  = unavailSet.has(dateStr)
          const dayComps   = inspector.complaints.filter(c =>
            c.scheduledDate && format(parseISO(c.scheduledDate), 'yyyy-MM-dd') === dateStr
          )

          if (isUnavail) {
            return (
              <div key={dateStr} className="border-r last:border-r-0 p-1.5 bg-red-50">
                <div className="flex items-center gap-1 text-[10px] text-red-400">
                  <ZapOff size={10} />
                  <span>{t('scheduling.unavailable')}</span>
                </div>
              </div>
            )
          }

          return (
            <div key={dateStr} className="border-r last:border-r-0 p-1.5 space-y-1">
              {TIME_WINDOWS.map(tw => {
                const twComps = dayComps.filter(c => c.scheduledTimeWindow === tw)
                const isOver  = overCell?.inspectorId === inspector.id &&
                                overCell?.date === dateStr &&
                                overCell?.timeWindow === tw
                return (
                  <div key={tw}>
                    <p className="text-[9px] font-medium text-gray-300 mb-0.5 uppercase">{tw}</p>
                    <DropCell
                      inspectorId={inspector.id}
                      date={day}
                      timeWindow={tw}
                      complaints={twComps}
                      canManage={canManage}
                      isOver={isOver}
                      onDragEnter={onDragEnter}
                      onDragLeave={onDragLeave}
                      onDrop={onDrop}
                      onDragStart={onDragStart}
                      onUnschedule={onUnschedule}
                    />
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Unscheduled Tray ──────────────────────────────────────────────────────────

interface UnscheduledTrayProps {
  complaints:  UnscheduledComplaint[]
  canManage:   boolean
  onDragStart: (payload: DragPayload) => void
}

function UnscheduledTray({ complaints, canManage, onDragStart }: UnscheduledTrayProps) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 border-b bg-gray-50 shrink-0">
        <div className="flex items-center gap-2">
          <Clock size={14} className="text-amber-500" />
          <span className="text-xs font-semibold text-gray-700">{t('scheduling.unscheduled')}</span>
        </div>
        <span className="text-xs font-bold text-amber-600 bg-amber-100 rounded-full px-2 py-0.5">
          {complaints.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {complaints.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <CalendarDays size={24} className="text-gray-300 mb-2" />
            <p className="text-xs text-gray-400">{t('scheduling.allScheduled')}</p>
          </div>
        )}
        {complaints.map(c => (
          <ComplaintCard
            key={c.id}
            complaint={c}
            canManage={canManage}
            onDragStart={onDragStart}
          />
        ))}
      </div>

      {canManage && complaints.length > 0 && (
        <div className="p-2 border-t bg-gray-50 shrink-0">
          <p className="text-[10px] text-gray-400 text-center">
            {t('scheduling.dragHint')}
          </p>
        </div>
      )}
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export function SchedulingPage() {
  const { t }   = useTranslation()
  const canManage   = usePermission('schedule:manage')
  const [view, setView]       = useState<'week' | 'day'>('week')
  const [anchor, setAnchor]   = useState(new Date())
  const [districtId, setDistrictId] = useState<string>('')

  const [unavailInspector, setUnavailInspector] = useState<{ id: string; fullName: string } | null>(null)

  const [pendingDrop, setPendingDrop] = useState<{
    payload: DragPayload
    inspectorId: string
    date: string
    timeWindow: TimeWindow
  } | null>(null)
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([])
  const [isForcing, setIsForcing] = useState(false)

  const [dragging, setDragging]   = useState<DragPayload | null>(null)
  const [overCell, setOverCell]   = useState<{
    inspectorId: string; date: string; timeWindow: TimeWindow
  } | null>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const days = view === 'week' ? weekDays(anchor) : [anchor]
  const start = isoDate(days[0])
  const end   = isoDate(days[days.length - 1])

  const { data, isLoading, isFetching, refetch } = useCalendar({
    start,
    end,
    ...(districtId ? { districtId } : {}),
  })

  const { data: districts } = useDistricts()

  const scheduleMut    = useScheduleComplaint({ onConflict: handleConflict })
  const rescheduleMut  = useRescheduleComplaint({ onConflict: handleConflict })
  const unscheduleMut  = useUnscheduleComplaint()

  function handleConflict(cs: ScheduleConflict[]) {
    setConflicts(cs)
  }

  const handleDrop = useCallback((inspectorId: string, date: Date, timeWindow: TimeWindow) => {
    if (!dragging) return
    setOverCell(null)

    const dateStr = isoDate(date)

    if (
      dragging.fromInspectorId === inspectorId &&
      dragging.fromDate && format(parseISO(dragging.fromDate), 'yyyy-MM-dd') === dateStr &&
      dragging.fromTimeWindow === timeWindow
    ) {
      setDragging(null)
      return
    }

    const payload = { scheduledDate: dateStr, scheduledTimeWindow: timeWindow }

    if (dragging.fromDate) {
      rescheduleMut.mutate(
        { id: dragging.complaintId, payload },
        {
          onError: (err: unknown) => {
            const apiErr = err as { response?: { data?: { error?: { conflicts?: ScheduleConflict[] } } } }
            const cs = apiErr?.response?.data?.error?.conflicts
            if (cs && cs.length > 0) {
              setPendingDrop({ payload: dragging, inspectorId, date: dateStr, timeWindow })
              setConflicts(cs)
            }
          },
        }
      )
    } else {
      scheduleMut.mutate(
        { id: dragging.complaintId, payload },
        {
          onError: (err: unknown) => {
            const apiErr = err as { response?: { data?: { error?: { conflicts?: ScheduleConflict[] } } } }
            const cs = apiErr?.response?.data?.error?.conflicts
            if (cs && cs.length > 0) {
              setPendingDrop({ payload: dragging, inspectorId, date: dateStr, timeWindow })
              setConflicts(cs)
            }
          },
        }
      )
    }

    setDragging(null)
  }, [dragging, scheduleMut, rescheduleMut])

  const handleForceSchedule = async () => {
    if (!pendingDrop) return
    setIsForcing(true)
    try {
      const payload = {
        scheduledDate:       pendingDrop.date,
        scheduledTimeWindow: pendingDrop.timeWindow,
        force:               true,
      }
      if (pendingDrop.payload.fromDate) {
        await schedulingService.reschedule(pendingDrop.payload.complaintId, payload)
      } else {
        await schedulingService.schedule(pendingDrop.payload.complaintId, payload)
      }
      toast.success(t('scheduling.scheduledSuccess'))
      refetch()
    } catch {
      toast.error(t('scheduling.failedForceSchedule'))
    } finally {
      setIsForcing(false)
      setPendingDrop(null)
      setConflicts([])
    }
  }

  const handleUnschedule = (id: string) => {
    unscheduleMut.mutate({ id })
  }

  const handleDragEnter = (inspectorId: string, date: Date, tw: TimeWindow) => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    setOverCell({ inspectorId, date: isoDate(date), timeWindow: tw })
  }

  const handleDragLeave = () => {
    leaveTimer.current = setTimeout(() => setOverCell(null), 80)
  }

  const prev = () => view === 'week' ? setAnchor(d => subWeeks(d, 1)) : setAnchor(d => addDays(d, -1))
  const next = () => view === 'week' ? setAnchor(d => addWeeks(d, 1)) : setAnchor(d => addDays(d, 1))
  const goToday = () => setAnchor(new Date())

  const rangeLabel = view === 'week'
    ? `${format(days[0], 'MMM d')} – ${format(days[6], 'MMM d, yyyy')}`
    : format(anchor, 'EEEE, MMMM d, yyyy')

  // Time window labels (computed inside component for i18n)
  const TIME_WINDOW_LABELS: Record<TimeWindow, string> = {
    AM:       '08:00 – 12:00',
    PM:       '12:00 – 17:00',
    FULL_DAY: t('scheduling.fullDay'),
  }

  return (
    <div className="flex flex-col h-full">
      {unavailInspector && (
        <UnavailabilityModal
          inspector={unavailInspector}
          onClose={() => setUnavailInspector(null)}
        />
      )}

      {conflicts.length > 0 && pendingDrop && (
        <ConflictModal
          conflicts={conflicts}
          onForce={handleForceSchedule}
          onCancel={() => { setConflicts([]); setPendingDrop(null) }}
          isForcing={isForcing}
        />
      )}

      <PageHeader
        title={t('scheduling.title')}
        description={t('scheduling.description')}
      />

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 px-1 pb-4 flex-wrap">
        <div className="flex items-center gap-2">
          <button
            onClick={prev}
            className="rounded-md border border-gray-300 p-1.5 hover:bg-gray-50 transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={goToday}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 transition-colors"
          >
            {t('scheduling.todayBtn')}
          </button>
          <button
            onClick={next}
            className="rounded-md border border-gray-300 p-1.5 hover:bg-gray-50 transition-colors"
          >
            <ChevronRight size={16} />
          </button>
          <span className="text-sm font-semibold text-gray-700 ml-1">{rangeLabel}</span>
          {isFetching && <Loader2 size={14} className="animate-spin text-gray-400" />}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={districtId}
            onChange={e => setDistrictId(e.target.value)}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white"
          >
            <option value="">{t('scheduling.allDistricts')}</option>
            {districts?.map(d => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>

          <div className="flex rounded-md border border-gray-300 overflow-hidden">
            <button
              onClick={() => setView('week')}
              className={clsx(
                'px-3 py-1.5 text-xs font-medium transition-colors',
                view === 'week' ? 'bg-brand-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
              )}
            >
              {t('scheduling.week')}
            </button>
            <button
              onClick={() => setView('day')}
              className={clsx(
                'px-3 py-1.5 text-xs font-medium transition-colors border-l border-gray-300',
                view === 'day' ? 'bg-brand-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
              )}
            >
              {t('scheduling.day')}
            </button>
          </div>

          <button
            onClick={() => refetch()}
            className="rounded-md border border-gray-300 p-1.5 hover:bg-gray-50 transition-colors"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Main layout */}
      <div className="flex flex-1 gap-4 min-h-0">
        <div className="flex-1 flex flex-col rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden min-w-0">
          {/* Column headers */}
          <div className="flex border-b bg-gray-50 shrink-0">
            <div className="w-40 shrink-0 border-r p-2">
              <div className="flex items-center gap-1.5 text-[10px] text-gray-400 font-medium uppercase">
                <User size={10} />
                {t('scheduling.inspectorColumn')}
              </div>
            </div>
            <div
              className="flex-1 grid"
              style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}
            >
              {days.map(day => (
                <div
                  key={isoDate(day)}
                  className={clsx(
                    'border-r last:border-r-0 px-2 py-2 text-center',
                    isToday(day) && 'bg-brand-50',
                  )}
                >
                  <p className="text-[10px] font-medium text-gray-400 uppercase">
                    {format(day, 'EEE')}
                  </p>
                  <p className={clsx(
                    'text-sm font-bold mt-0.5',
                    isToday(day) ? 'text-brand-600' : 'text-gray-700'
                  )}>
                    {format(day, 'd')}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Inspector rows */}
          <div className="flex-1 overflow-y-auto">
            {isLoading && (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={24} className="animate-spin text-gray-300" />
              </div>
            )}

            {!isLoading && data?.inspectors.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <User size={32} className="text-gray-200 mb-3" />
                <p className="text-sm text-gray-400">{t('scheduling.noInspectors')}</p>
              </div>
            )}

            {!isLoading && data?.inspectors.map(inspector => (
              <InspectorRow
                key={inspector.id}
                inspector={inspector}
                days={days}
                canManage={canManage}
                overCell={overCell}
                onDragEnter={handleDragEnter}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragStart={setDragging}
                onUnschedule={handleUnschedule}
                onManageUnavailability={setUnavailInspector}
              />
            ))}
          </div>

          {/* Legend */}
          <div className="border-t bg-gray-50 px-3 py-2 shrink-0 flex items-center gap-4 flex-wrap">
            {Object.entries(SEVERITY_DOT).map(([sev, cls]) => (
              <div key={sev} className="flex items-center gap-1.5">
                <span className={clsx('h-2.5 w-2.5 rounded-full', cls)} />
                <span className="text-[10px] text-gray-500">{sev}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5">
              <div className="h-2.5 w-1 rounded-full bg-red-500" />
              <span className="text-[10px] text-gray-500">{t('scheduling.urgent')}</span>
            </div>
            {Object.entries(TIME_WINDOW_LABELS).map(([tw, label]) => (
              <div key={tw} className="flex items-center gap-1">
                <span className="text-[10px] font-semibold text-gray-400">{tw}:</span>
                <span className="text-[10px] text-gray-400">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Unscheduled tray */}
        <div className="w-56 shrink-0 rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col">
          <UnscheduledTray
            complaints={data?.unscheduled ?? []}
            canManage={canManage}
            onDragStart={setDragging}
          />
        </div>
      </div>
    </div>
  )
}
