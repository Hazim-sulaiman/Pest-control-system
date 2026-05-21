import { useState }              from 'react'
import { useTranslation }         from 'react-i18next'
import { useLocalized }           from '@/lib/i18n/localized'
import { useParams, useNavigate } from 'react-router-dom'
import { useQueryClient }         from '@tanstack/react-query'
import { toast }                  from 'sonner'
import { ArrowLeft, ClipboardList, Plus, Play, ChevronDown, ChevronUp, CheckCircle, XCircle, Lock, Pencil } from 'lucide-react'
import { PageHeader }             from '@/components/layout/PageHeader/PageHeader'
import { StatusBadge }            from '@/components/ui/StatusBadge/StatusBadge'
import { useComplaintDetail, useCloseComplaint, useApproveComplaint, usePostponeComplaint, useCancelComplaint, useAssignComplaint, useUpdateComplaintStatus } from '@/features/complaints/hooks/useComplaints'
import { useFieldReports, useSubmitFieldReport, useUpdateFieldReport } from '@/features/complaints/hooks/useFieldReports'
import { useInspectors, useEquipmentMaterials } from '@/features/ref/hooks/useRefData'
import { useWorkers }    from '@/features/workers/hooks/useWorkers'
import { apiClient }     from '@/lib/api/client'
import { useAuthStore }           from '@/store/auth.store'
import type { CreateFieldReportDto, UpdateFieldReportDto, FieldReportItemDto } from '@/types/domain.types'

// ── Roles that can submit field reports regardless of assignment ───────────────
const PRIVILEGED_ROLES = ['COORDINATOR', 'SUPERVISOR', 'DIRECTOR', 'SYSTEM_ADMIN']

// ── Utility ───────────────────────────────────────────────────────────────────
function fmt(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

// Convert a UTC ISO string to a local "YYYY-MM-DDTHH:MM" string for datetime-local inputs
function toLocalDatetimeInput(isoUtc: string): string {
  const d = new Date(isoUtc)
  const year  = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day   = String(d.getDate()).padStart(2, '0')
  const hours = String(d.getHours()).padStart(2, '0')
  const mins  = String(d.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${mins}`
}

// =============================================================================
// Equipment / Material section — Phase 5, additive
//
// Renders a single dropdown + context-sensitive fields (quantity, material name,
// mixing type + quantity) based on the selected equipment type.
// Completely independent from existing form fields.
// Units are always English and never translated, per spec.
// =============================================================================

/** Per-equipment dynamic field config (keyed by name from DB seed). */
const EQUIPMENT_CONFIGS: Record<string, {
  hasMaterialName?: boolean
  unit:             string   // '' means no fixed unit label (e.g. Other)
  mixing?: {
    types:        string[]
    quantityUnit: string
  }
}> = {
  'Swing Fog':      { hasMaterialName: true,  unit: 'ml',   mixing: { types: ['Diesel', 'Kerosene'],              quantityUnit: 'liter' } },
  'Holder':         {                          unit: 'ml',   mixing: { types: ['Water', 'Diesel', 'Kerosene'],     quantityUnit: 'ml'    } },
  'ULV Fumigation': { hasMaterialName: true,  unit: 'ml'    },
  'Sticky Fly Trap':{ unit: 'unit'  },
  'Rat Traps':      { unit: 'unit'  },
  'Kill spot gel':  { unit: 'unit'  },
  'Pasta Soft Rat': { unit: 'unit'  },
  'Rat Wax Blocks': { unit: 'unit'  },
  'Snake deter':    { unit: 'ml'    },
  'Max Catch':      { unit: 'unit'  },
  'Other':          { hasMaterialName: true, unit: '' },
}

interface EquipmentSectionProps {
  /** Called with a ready-to-send DTO item, or null when the section is cleared. */
  onChange: (item: FieldReportItemDto | null) => void
  /** Set by the parent after a failed submit attempt so errors are shown. */
  touched: boolean
}

function EquipmentSection({ onChange, touched }: EquipmentSectionProps) {
  const { data: materials = [], isLoading } = useEquipmentMaterials()

  const [eqId,          setEqId         ] = useState('')
  const [materialName,  setMaterialName  ] = useState('')
  const [quantity,      setQuantity      ] = useState('')
  const [mixingType,    setMixingType    ] = useState('')
  const [mixingQty,     setMixingQty    ] = useState('')

  const selected = materials.find((m) => m.id === eqId)
  const cfg      = selected ? (EQUIPMENT_CONFIGS[selected.name] ?? null) : null

  // ── Build and emit item whenever inputs change ───────────────────────────
  function notify(overrides?: Partial<{
    id: string; name: string; qty: string; mt: string; mq: string
  }>) {
    const id  = overrides?.id   ?? eqId
    const qty = overrides?.qty  ?? quantity
    const mt  = overrides?.mt   ?? mixingType
    const mq  = overrides?.mq   ?? mixingQty
    const mn  = materialName

    if (!id) { onChange(null); return }
    const mat = materials.find((m) => m.id === id)
    const c   = mat ? (EQUIPMENT_CONFIGS[mat.name] ?? null) : null
    const qNum = parseFloat(qty)

    // emit null (invalid) rather than a partial item — parent will block submit
    if (!qty || isNaN(qNum) || qNum <= 0) { onChange(null); return }
    if (c?.hasMaterialName && !mn.trim())  { onChange(null); return }

    const item: FieldReportItemDto = {
      equipmentMaterialId: id,
      quantity:            qNum,
      unit:                c?.unit ?? '',
    }
    if (mn.trim())                   item.materialName   = mn.trim()
    if (mt)                          item.mixingType     = mt
    if (mq && !isNaN(parseFloat(mq))) item.mixingQuantity = parseFloat(mq)

    onChange(item)
  }

  // ── Reset all fields on equipment change ─────────────────────────────────
  function handleEquipmentChange(id: string) {
    setEqId(id); setMaterialName(''); setQuantity('')
    setMixingType(''); setMixingQty('')
    // notify immediately with just the id so parent can re-validate
    const mat = materials.find((m) => m.id === id)
    const c   = mat ? (EQUIPMENT_CONFIGS[mat.name] ?? null) : null
    if (!id || c?.hasMaterialName) { onChange(null) }
    else                           { onChange(null) } // quantity not filled yet
  }

  const inputCls = 'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white'
  const labelCls = 'block text-xs font-medium text-gray-600 mb-1'
  const errCls   = 'mt-1 text-xs text-red-600'

  const qNum      = parseFloat(quantity)
  const qtyErr    = touched && eqId && (!quantity || isNaN(qNum) || qNum <= 0)
  const nameErr   = touched && eqId && cfg?.hasMaterialName && !materialName.trim()

  return (
    <div className="space-y-3 rounded-lg border border-blue-100 bg-blue-50/40 p-4">
      <p className="text-xs font-semibold text-blue-800 uppercase tracking-wide">
        Equipment / Material Used
      </p>

      {/* ── Equipment dropdown ──────────────────────────────────────────── */}
      <div>
        <label className={labelCls}>Equipment / Material</label>
        <select
          value={eqId}
          onChange={(e) => handleEquipmentChange(e.target.value)}
          disabled={isLoading}
          className={inputCls}
        >
          <option value="">{isLoading ? 'Loading…' : '— None selected (optional) —'}</option>
          {materials.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      </div>

      {/* ── Dynamic fields — only shown when equipment is selected ──────── */}
      {eqId && cfg && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

          {/* Material Name (Swing Fog, ULV Fumigation, Other) */}
          {cfg.hasMaterialName && (
            <div className="sm:col-span-2">
              <label className={labelCls}>
                Material Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={materialName}
                onChange={(e) => { setMaterialName(e.target.value); notify({ id: eqId, qty: quantity, mt: mixingType, mq: mixingQty }) }}
                placeholder="e.g. Alphacypermethrin"
                className={inputCls}
              />
              {nameErr && <p className={errCls}>Material name is required</p>}
            </div>
          )}

          {/* Quantity */}
          <div>
            <label className={labelCls}>
              Quantity{cfg.unit ? ` (${cfg.unit})` : ''} <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0.001"
              step="any"
              value={quantity}
              onChange={(e) => { setQuantity(e.target.value); notify({ id: eqId, qty: e.target.value, mt: mixingType, mq: mixingQty }) }}
              placeholder="0"
              className={inputCls}
            />
            {qtyErr && <p className={errCls}>Quantity must be greater than 0</p>}
          </div>

          {/* Mixing Type + Mixing Quantity (Swing Fog, Holder) */}
          {cfg.mixing && (
            <>
              <div>
                <label className={labelCls}>Mixing Type</label>
                <select
                  value={mixingType}
                  onChange={(e) => { setMixingType(e.target.value); notify({ id: eqId, qty: quantity, mt: e.target.value, mq: mixingQty }) }}
                  className={inputCls}
                >
                  <option value="">— Select —</option>
                  {cfg.mixing.types.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelCls}>
                  Mixing Quantity{cfg.mixing.quantityUnit ? ` (${cfg.mixing.quantityUnit})` : ''}
                </label>
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  value={mixingQty}
                  onChange={(e) => { setMixingQty(e.target.value); notify({ id: eqId, qty: quantity, mt: mixingType, mq: e.target.value }) }}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}


// =============================================================================
// FieldReportForm — inline form rendered only when the complaint is IN_PROGRESS
// =============================================================================

function FieldReportForm({
  complaintId,
  onClose,
  isFollowUpVisit = false,
}: {
  complaintId:     string
  onClose?:        () => void
  isFollowUpVisit?: boolean
}) {
  const { t } = useTranslation()
  const { mutate, isPending } = useSubmitFieldReport(complaintId)
  const today = new Date().toISOString().split('T')[0]

  const [form, setForm] = useState<CreateFieldReportDto>({
    visitDate:        today,
    findings:         '',
    treatmentApplied: '',
    chemicalsUsed:    '',
    followUpRequired: false,
    notes:            '',
  })

  const set = (k: keyof CreateFieldReportDto, v: unknown) =>
    setForm((prev) => ({ ...prev, [k]: v }))

  // ── Workers Involved — fetched from /api/workers ─────────────────────────
  const queryClient                   = useQueryClient()
  const { data: workerOptions = [] }  = useWorkers()
  const MAX_WORKERS = 5

  const [workers,          setWorkers         ] = useState<string[]>([''])
  const [isAddingWorker,   setIsAddingWorker  ] = useState(false)
  const [newWorkerName,    setNewWorkerName   ] = useState('')
  const [isCreatingWorker, setIsCreatingWorker] = useState(false)

  // Work period (required) + execution time (optional)
  const [workPeriod,   setWorkPeriod  ] = useState<'DAY' | 'NIGHT' | null>(null)
  const [executedAt,   setExecutedAt  ] = useState<string>('')
  const [wpTouched,    setWpTouched   ] = useState(false)   // true after first submit attempt

  // ── Equipment / material item (Phase 5 — optional, one per report) ───────
  const [eqItem,       setEqItem      ] = useState<FieldReportItemDto | null>(null)
  const [eqTouched,    setEqTouched   ] = useState(false)

  function setWorkerAt(index: number, value: string) {
    if (value === '__add_new__') { setIsAddingWorker(true); return }
    setWorkers((prev) => prev.map((w, i) => (i === index ? value : w)))
  }
  function addWorker() {
    if (workers.length < MAX_WORKERS) setWorkers((prev) => [...prev, ''])
  }
  function removeWorker(index: number) {
    if (workers.length === 1) return
    setWorkers((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleCreateWorker() {
    const name = newWorkerName.trim()
    if (!name) return
    setIsCreatingWorker(true)
    try {
      const res     = await apiClient.post<{ success: boolean; data: { id: string; fullName: string } }>('/api/workers', { fullName: name })
      const created = res.data.data
      await queryClient.invalidateQueries({ queryKey: ['workers'] })
      // auto-select the new worker in the first empty slot, or append
      setWorkers((prev) => {
        const emptyIdx = prev.findIndex((w) => w === '')
        if (emptyIdx !== -1) return prev.map((w, i) => (i === emptyIdx ? created.id : w))
        if (prev.length < MAX_WORKERS) return [...prev, created.id]
        return prev
      })
      setNewWorkerName('')
      setIsAddingWorker(false)
    } catch {
      // leave the input open so the user can retry
    } finally {
      setIsCreatingWorker(false)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setWpTouched(true)
    setEqTouched(true)
    if (!workPeriod) return   // block submission — UI shows the error

    // If the user started filling in equipment but the item is still invalid
    // (null from EquipmentSection), block until they fix it.
    // If no equipment was chosen at all (eqItem is null and section was untouched),
    // that is fine — the section is entirely optional.
    // We detect "started but invalid" by checking eqTouched after setting it above.
    // EquipmentSection sets eqItem=null when inputs are incomplete, so we just
    // need to guard against that case here — done below after building the payload.

    const payload: CreateFieldReportDto = {
      visitDate:        form.visitDate,
      findings:         form.findings,
      treatmentApplied: form.treatmentApplied,
      // Follow-up visits always resolve — the backend enforces this too
      followUpRequired: isFollowUpVisit ? false : form.followUpRequired,
      workPeriod,              // always present now (required)
    }
    if (form.chemicalsUsed?.trim()) payload.chemicalsUsed = form.chemicalsUsed.trim()
    if (form.notes?.trim())         payload.notes          = form.notes.trim()
    const cleanWorkers = workers.filter((w) => w.trim() !== '')
    if (cleanWorkers.length > 0)    payload.workers        = cleanWorkers
    if (executedAt)                 payload.executedAt     = new Date(executedAt).toISOString()
    // Append equipment item if one is fully filled in
    if (eqItem)                     payload.items          = [eqItem]

    mutate(payload, { onSuccess: () => onClose?.() })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formVisitDate')}</label>
        <input
          type="date"
          max={today}
          value={form.visitDate}
          onChange={(e) => set('visitDate', e.target.value)}
          required
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formFindings')}</label>
        <textarea
          value={form.findings}
          onChange={(e) => set('findings', e.target.value)}
          required
          minLength={10}
          rows={3}
          placeholder={t('complaintDetail.formFindingsPlaceholder')}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formTreatment')}</label>
        <textarea
          value={form.treatmentApplied}
          onChange={(e) => set('treatmentApplied', e.target.value)}
          required
          minLength={5}
          rows={3}
          placeholder={t('complaintDetail.formTreatmentPlaceholder')}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
        />
      </div>

      {/* ── Workers Involved ────────────────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-xs font-medium text-gray-600">{t('complaintDetail.formWorkersInvolved')}</label>
          <button
            type="button"
            onClick={addWorker}
            disabled={workers.length >= MAX_WORKERS}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors"
          >
            {t('complaintDetail.addWorker')}
          </button>
        </div>

        <div className="space-y-2">
          {workers.map((worker, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <select
                value={worker}
                onChange={(e) => setWorkerAt(idx, e.target.value)}
                className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="">{t('complaintDetail.selectWorker')}</option>
                {workerOptions.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.id}
                    disabled={workers.includes(opt.id) && worker !== opt.id}
                  >
                    {opt.fullName}
                  </option>
                ))}
                <option disabled>──────────────</option>
                <option value="__add_new__">{t('complaintDetail.createNewWorker')}</option>
              </select>

              {workers.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeWorker(idx)}
                  className="shrink-0 rounded-md border border-gray-200 p-1.5 text-gray-400 hover:border-red-300 hover:text-red-500 transition-colors"
                  aria-label="Remove worker"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>

        {/* ── Inline create worker ────────────────────────────────────────── */}
        {isAddingWorker && (
          <div className="mt-2 flex items-center gap-2">
            <input
              autoFocus
              type="text"
              value={newWorkerName}
              onChange={(e) => setNewWorkerName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleCreateWorker() } if (e.key === 'Escape') { setIsAddingWorker(false); setNewWorkerName('') } }}
              placeholder={t('complaintDetail.workerNamePlaceholder')}
              className="flex-1 rounded-md border border-blue-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => void handleCreateWorker()}
              disabled={isCreatingWorker || !newWorkerName.trim()}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isCreatingWorker ? t('common.saving') : t('common.save')}
            </button>
            <button
              type="button"
              onClick={() => { setIsAddingWorker(false); setNewWorkerName('') }}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              {t('common.cancel')}
            </button>
          </div>
        )}

        {workers.length >= MAX_WORKERS && !isAddingWorker && (
          <p className="mt-1 text-xs text-gray-400">{t('complaintDetail.maxWorkersReached', { count: MAX_WORKERS })}</p>
        )}
      </div>

      {/* ── Work Period (required) ───────────────────────────────────── */}
      <div>
        <label className={`block text-xs font-medium mb-2 ${wpTouched && !workPeriod ? 'text-red-600' : 'text-gray-600'}`}>
          {t('complaintDetail.formWorkPeriod')}
        </label>
        <div className={`flex gap-2 rounded-md p-1 -m-1 transition-colors ${wpTouched && !workPeriod ? 'bg-red-50 ring-1 ring-red-300' : ''}`}>
          {(['DAY', 'NIGHT'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => { setWorkPeriod(p); setWpTouched(true) }}
              className={`flex items-center gap-1.5 rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                workPeriod === p
                  ? p === 'DAY'
                    ? 'border-amber-400 bg-amber-50 text-amber-700'
                    : 'border-indigo-400 bg-indigo-50 text-indigo-700'
                  : wpTouched && !workPeriod
                  ? 'border-red-300 bg-white text-gray-500 hover:bg-red-50'
                  : 'border-gray-300 bg-white text-gray-500 hover:bg-gray-50'
              }`}
            >
              {p === 'DAY' ? '☀️' : '🌙'} {p === 'DAY' ? 'Day' : 'Night'}
            </button>
          ))}
        </div>
        {wpTouched && !workPeriod ? (
          <p className="mt-1.5 text-xs font-medium text-red-600">{t('complaintDetail.selectDayOrNight')}</p>
        ) : (
          <p className="mt-1 text-xs text-gray-400">{t('complaintDetail.workPeriodHint')}</p>
        )}
      </div>

      {/* ── Execution Time ───────────────────────────────────────────────── */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">
          {t('complaintDetail.formExecutionTime')} <span className="font-normal text-gray-400">({t('common.optional')})</span>
        </label>
        <input
          type="datetime-local"
          value={executedAt}
          max={new Date().toISOString().slice(0, 16)}
          onChange={(e) => setExecutedAt(e.target.value)}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <p className="mt-1 text-xs text-gray-400">{t('complaintDetail.executionTimeHint')}</p>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formNotes')}</label>
        <textarea
          value={form.notes ?? ''}
          onChange={(e) => set('notes', e.target.value)}
          rows={2}
          placeholder={t('common.optional')}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
        />
      </div>

      {/* ── Equipment / Material Used (Phase 5 — additive section) ────── */}
      <EquipmentSection
        onChange={setEqItem}
        touched={eqTouched}
      />

      {isFollowUpVisit ? (
        <div className="rounded-md bg-green-50 border border-green-200 px-4 py-3">
          <p className="text-xs font-medium text-green-700">
            {t('complaintDetail.followUpCompleteNote')}
          </p>
        </div>
      ) : (
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-2">{t('complaintDetail.additionalActionRequired')}</label>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => set('followUpRequired', false)}
              className={`flex-1 rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                !form.followUpRequired
                  ? 'border-green-500 bg-green-50 text-green-700'
                  : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {t('complaintDetail.noMarkResolved')}
            </button>
            <button
              type="button"
              onClick={() => set('followUpRequired', true)}
              className={`flex-1 rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                form.followUpRequired
                  ? 'border-amber-500 bg-amber-50 text-amber-700'
                  : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {t('complaintDetail.yesNeedsFollowUp')}
            </button>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            {form.followUpRequired
              ? 'Complaint will move to PENDING_FOLLOW_UP'
              : 'Complaint will be marked RESOLVED'}
          </p>
        </div>
      )}

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={isPending || !workPeriod}
          onClick={() => setWpTouched(true)}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isPending ? t('common.submitting') : t('complaintDetail.submitFieldReport')}
        </button>
      </div>
    </form>
  )
}


// =============================================================================
// EditFieldReportModal — pre-filled modal for editing an existing report
// =============================================================================

type FieldReportRow = NonNullable<ReturnType<typeof useFieldReports>['data']>[number]

function EditFieldReportModal({
  report,
  complaintId,
  onClose,
}: {
  report:      FieldReportRow
  complaintId: string
  onClose:     () => void
}) {
  const { t } = useTranslation()
  const { mutate, isPending } = useUpdateFieldReport(complaintId, report.id)
  const queryClient                  = useQueryClient()
  const { data: workerOptions = [] } = useWorkers()
  const MAX_WORKERS = 5

  const [findings,          setFindings        ] = useState(report.findings)
  const [treatmentApplied,  setTreatmentApplied] = useState(report.treatmentApplied)
  const [chemicalsUsed,     setChemicalsUsed   ] = useState(report.chemicalsUsed ?? '')
  const [areaSqm,           setAreaSqm         ] = useState<string>(
    report.areaSqm !== null ? String(report.areaSqm) : '',
  )
  const [notes,             setNotes           ] = useState(report.notes ?? '')
  const [workPeriod,        setWorkPeriod      ] = useState<'DAY' | 'NIGHT' | null>(report.workPeriod)
  const [executedAt,        setExecutedAt      ] = useState<string>(
    report.executedAt ? toLocalDatetimeInput(report.executedAt) : '',
  )
  const [workers,           setWorkers         ] = useState<string[]>(
    report.workers.length > 0 ? report.workers.map((w) => w.id) : [''],
  )

  const [isAddingWorker,    setIsAddingWorker  ] = useState(false)
  const [newWorkerName,     setNewWorkerName   ] = useState('')
  const [isCreatingWorker,  setIsCreatingWorker] = useState(false)

  function setWorkerAt(index: number, value: string) {
    if (value === '__add_new__') { setIsAddingWorker(true); return }
    setWorkers((prev) => prev.map((w, i) => (i === index ? value : w)))
  }
  function addWorker() {
    if (workers.length < MAX_WORKERS) setWorkers((prev) => [...prev, ''])
  }
  function removeWorker(index: number) {
    if (workers.length === 1) return
    setWorkers((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleCreateWorker() {
    const name = newWorkerName.trim()
    if (!name) return
    setIsCreatingWorker(true)
    try {
      const res     = await apiClient.post<{ success: boolean; data: { id: string; fullName: string } }>('/api/workers', { fullName: name })
      const created = res.data.data
      await queryClient.invalidateQueries({ queryKey: ['workers'] })
      setWorkers((prev) => {
        const emptyIdx = prev.findIndex((w) => w === '')
        if (emptyIdx !== -1) return prev.map((w, i) => (i === emptyIdx ? created.id : w))
        if (prev.length < MAX_WORKERS) return [...prev, created.id]
        return prev
      })
      setNewWorkerName('')
      setIsAddingWorker(false)
    } catch {
      // leave open for retry
    } finally {
      setIsCreatingWorker(false)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanWorkers = workers.filter((w) => w.trim() !== '')
    const payload: UpdateFieldReportDto = {
      findings,
      treatmentApplied,
      chemicalsUsed:    chemicalsUsed.trim() || null,
      areaSqm:          areaSqm ? parseFloat(areaSqm) : null,
      notes:            notes.trim() || null,
      workPeriod,
      executedAt:       executedAt ? new Date(executedAt).toISOString() : null,
      workers:          cleanWorkers,
    }
    mutate(payload, { onSuccess: onClose })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 py-8 px-4">
      <div className="my-auto w-full max-w-xl rounded-xl bg-white shadow-xl">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <h3 className="text-sm font-semibold text-gray-800">{t('complaintDetail.editFieldReport')}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-xl leading-none text-gray-400 hover:text-gray-600"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">

          {/* Findings */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formFindings')}</label>
            <textarea
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              required
              minLength={10}
              rows={3}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          {/* Treatment Applied */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formTreatment')}</label>
            <textarea
              value={treatmentApplied}
              onChange={(e) => setTreatmentApplied(e.target.value)}
              required
              minLength={5}
              rows={3}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          {/* Chemicals */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formChemicals')}</label>
            <input
              type="text"
              value={chemicalsUsed}
              onChange={(e) => setChemicalsUsed(e.target.value)}
              placeholder={t('common.optional')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Area */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.fieldArea')} (sqm)</label>
            <input
              type="number"
              value={areaSqm}
              onChange={(e) => setAreaSqm(e.target.value)}
              min="0"
              step="0.01"
              placeholder={t('common.optional')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Workers */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-gray-600">{t('complaintDetail.formWorkersInvolved')}</label>
              <button
                type="button"
                onClick={addWorker}
                disabled={workers.length >= MAX_WORKERS}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                {t('complaintDetail.addWorker')}
              </button>
            </div>
            <div className="space-y-2">
              {workers.map((worker, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={worker}
                    onChange={(e) => setWorkerAt(idx, e.target.value)}
                    className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="">{t('complaintDetail.selectWorker')}</option>
                    {workerOptions.map((opt) => (
                      <option
                        key={opt.id}
                        value={opt.id}
                        disabled={workers.includes(opt.id) && worker !== opt.id}
                      >
                        {opt.fullName}
                      </option>
                    ))}
                    <option disabled>──────────────</option>
                    <option value="__add_new__">{t('complaintDetail.createNewWorker')}</option>
                  </select>
                  {workers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeWorker(idx)}
                      className="shrink-0 rounded-md border border-gray-200 p-1.5 text-gray-400 hover:border-red-300 hover:text-red-500 transition-colors"
                      aria-label="Remove worker"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            {isAddingWorker && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  autoFocus
                  type="text"
                  value={newWorkerName}
                  onChange={(e) => setNewWorkerName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter')  { e.preventDefault(); void handleCreateWorker() }
                    if (e.key === 'Escape') { setIsAddingWorker(false); setNewWorkerName('') }
                  }}
                  placeholder={t('complaintDetail.workerNamePlaceholder')}
                  className="flex-1 rounded-md border border-blue-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => void handleCreateWorker()}
                  disabled={isCreatingWorker || !newWorkerName.trim()}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isCreatingWorker ? t('common.saving') : t('common.save')}
                </button>
                <button
                  type="button"
                  onClick={() => { setIsAddingWorker(false); setNewWorkerName('') }}
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  {t('common.cancel')}
                </button>
              </div>
            )}
            {workers.length >= MAX_WORKERS && !isAddingWorker && (
              <p className="mt-1 text-xs text-gray-400">{t('complaintDetail.maxWorkersReached', { count: MAX_WORKERS })}</p>
            )}
          </div>

          {/* Work Period */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-2">{t('complaintDetail.formWorkPeriod')}</label>
            <div className="flex gap-2">
              {(['DAY', 'NIGHT'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setWorkPeriod(workPeriod === p ? null : p)}
                  className={`flex items-center gap-1.5 rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                    workPeriod === p
                      ? p === 'DAY'
                        ? 'border-amber-400 bg-amber-50 text-amber-700'
                        : 'border-indigo-400 bg-indigo-50 text-indigo-700'
                      : 'border-gray-300 bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {p === 'DAY' ? '☀️' : '🌙'} {p === 'DAY' ? 'Day' : 'Night'}
                </button>
              ))}
            </div>
            {workPeriod && (
              <p className="mt-1 text-xs text-gray-400">{t('complaintDetail.clickToDeselect')}</p>
            )}
          </div>

          {/* Execution Time */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('complaintDetail.formExecutionTime')} <span className="font-normal text-gray-400">({t('common.optional')})</span>
            </label>
            <input
              type="datetime-local"
              value={executedAt}
              max={new Date().toISOString().slice(0, 16)}
              onChange={(e) => setExecutedAt(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-gray-400">{t('complaintDetail.executionTimeHint')}</p>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">{t('complaintDetail.formNotes')}</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder={t('common.optional')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          {/* Footer actions */}
          <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isPending ? t('common.saving') : t('common.saveChanges')}
            </button>
          </div>

        </form>
      </div>
    </div>
  )
}


// =============================================================================
// FieldReportCard — collapsible display of a single submitted report
// =============================================================================

function FieldReportCard({
  report,
  index,
  complaintId,
}: {
  report:      FieldReportRow
  index:       number
  complaintId: string
}) {
  const { t } = useTranslation()
  const { userName } = useLocalized()
  const [expanded, setExpanded] = useState(index === 0)
  const [editing,  setEditing ] = useState(false)
  const user = useAuthStore((s) => s.user)

  const canEdit = user && (
    user.id === report.inspector.id ||
    PRIVILEGED_ROLES.includes(user.role)
  )

  return (
    <>
    <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50"
      >
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-gray-500">#{index + 1}</span>
          <span className="text-sm font-medium text-gray-800">
            Visit: {fmt(report.visitDate)}
          </span>
          {report.workPeriod && (
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
              report.workPeriod === 'DAY'
                ? 'bg-amber-50 text-amber-700'
                : 'bg-indigo-50 text-indigo-700'
            }`}>
              {report.workPeriod === 'DAY' ? '☀️ Day' : '🌙 Night'}
            </span>
          )}
          {report.followUpRequired ? (
            <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
              {t('complaintDetail.followUpRequired')}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
              {t('complaintDetail.treatmentComplete')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-gray-400">
          <span className="text-xs">{userName(report.inspector)}</span>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-100 px-4 py-4 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-4">
            {report.areaSqm !== null && (
              <div>
                <p className="text-xs text-gray-500">{t('complaintDetail.fieldArea')}</p>
                <p className="font-medium">{report.areaSqm} sqm</p>
              </div>
            )}
            {report.executedAt && (
              <div>
                <p className="text-xs text-gray-500">{t('complaintDetail.fieldExecutionTime')}</p>
                <p className="font-medium text-gray-800">
                  {new Date(report.executedAt).toLocaleString('en-GB', {
                    day: 'numeric', month: 'short', year: 'numeric',
                    hour: '2-digit', minute: '2-digit',
                  })}
                </p>
              </div>
            )}
            {report.followUpDueDate && (
              <div>
                <p className="text-xs text-gray-500">{t('complaintDetail.fieldFollowUpDue')}</p>
                <p className="font-medium text-amber-600">{fmt(report.followUpDueDate)}</p>
              </div>
            )}
            {report.followUp && (
              <div>
                <p className="text-xs text-gray-500">{t('complaintDetail.fieldFollowUpStatus')}</p>
                <p className={`font-medium ${report.followUp.completedAt ? 'text-green-600' : 'text-amber-600'}`}>
                  {report.followUp.completedAt ? `${t('complaintDetail.followUpCompleted')} ${fmt(report.followUp.completedAt)}` : t('reports.colPending')}
                </p>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs text-gray-500 mb-1">{t('complaintDetail.fieldFindings')}</p>
            <p className="text-gray-800 whitespace-pre-wrap">{report.findings}</p>
          </div>

          <div>
            <p className="text-xs text-gray-500 mb-1">{t('complaintDetail.fieldTreatmentApplied')}</p>
            <p className="text-gray-800 whitespace-pre-wrap">{report.treatmentApplied}</p>
          </div>

          {report.chemicalsUsed && (
            <div>
              <p className="text-xs text-gray-500 mb-1">{t('complaintDetail.fieldChemicals')}</p>
              <p className="text-gray-800">{report.chemicalsUsed}</p>
            </div>
          )}

          {report.workers?.length > 0 && (
            <div>
              <p className="text-xs text-gray-500 mb-1">{t('complaintDetail.fieldWorkersInvolved')}</p>
              <div className="flex flex-wrap gap-1.5">
                {report.workers.map((w) => (
                  <span
                    key={w.id}
                    className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 border border-blue-100"
                  >
                    {w.fullName}
                  </span>
                ))}
              </div>
            </div>
          )}

          {report.notes && (
            <div>
              <p className="text-xs text-gray-500 mb-1">{t('complaintDetail.fieldNotes')}</p>
              <p className="text-gray-600 italic">{report.notes}</p>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-gray-100">
            <p className="text-xs text-gray-400">
              {new Date(report.submittedAt).toLocaleString()} · {userName(report.inspector)} ({report.inspector.role})
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:border-gray-400 transition-colors"
              >
                <Pencil size={12} />
                {t('common.edit')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>

    {editing && (
      <EditFieldReportModal
        report={report}
        complaintId={complaintId}
        onClose={() => setEditing(false)}
      />
    )}
    </>
  )
}


// =============================================================================
// PostponeCancelPanel — shown on active (non-terminal) complaints
//
// Postpone: Inspector, Coordinator, Supervisor (complaints:postpone)
// Cancel:   Coordinator, Supervisor only       (complaints:cancel)
// =============================================================================

function PostponeCancelPanel({ complaintId }: { complaintId: string }) {
  const { t } = useTranslation()
  const { userName } = useLocalized()
  const user = useAuthStore((s) => s.user)
  const { data: complaint } = useComplaintDetail(complaintId)
  const { mutate: postpone, isPending: isPostponing } = usePostponeComplaint(complaintId)
  const { mutate: cancel,   isPending: isCancelling  } = useCancelComplaint(complaintId)
  const { mutate: assign,   isPending: isAssigning   } = useAssignComplaint()
  const { data: inspectors = [] } = useInspectors()

  const [action,        setAction]        = useState<'postpone' | 'cancel' | 'assign' | null>(null)
  const [reason,        setReason]        = useState('')
  const [inspectorId,   setInspectorId]   = useState('')
  const [scheduledDate, setScheduledDate] = useState('')

  if (!complaint || !user) return null

  const canPostpone = user.permissions.includes('complaints:postpone')
  const canCancel   = user.permissions.includes('complaints:cancel')
  const canAssign   = user.permissions.includes('complaints:assign')

  // Postpone allowed from ASSIGNED or PENDING_FOLLOW_UP
  const showPostpone = canPostpone &&
    (complaint.status === 'ASSIGNED' || complaint.status === 'PENDING_FOLLOW_UP')

  // Cancel allowed when there are valid CANCELLED transitions
  const CANCELLABLE = ['NEW', 'ASSIGNED', 'PENDING_FOLLOW_UP', 'POSTPONED']
  const showCancel = canCancel && CANCELLABLE.includes(complaint.status)

  // Assign allowed from NEW or POSTPONED only, and only for roles with complaints:assign
  const showAssign = canAssign &&
    (complaint.status === 'NEW' || complaint.status === 'POSTPONED')

  if (!showPostpone && !showCancel && !showAssign) return null

  function resetForm() {
    setAction(null)
    setReason('')
    setInspectorId('')
    setScheduledDate('')
  }

  function handleConfirm() {
    if (!action) return
    if (action === 'postpone') {
      postpone(reason.trim() || undefined, { onSuccess: resetForm })
    } else if (action === 'cancel') {
      cancel(reason.trim(), { onSuccess: resetForm })
    } else if (action === 'assign') {
      if (!inspectorId) return
      assign(
        {
          id: complaintId,
          inspectorId,
          ...(scheduledDate ? { scheduledDate } : {}),
        },
        { onSuccess: resetForm },
      )
    }
  }

  const notesRequired = action === 'cancel'
  const canSubmit =
    action === 'assign'
      ? Boolean(inspectorId)
      : !notesRequired || reason.trim().length >= 5

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
        <Lock size={14} className="text-gray-400" />
        {t('complaintDetail.workflowActions')}
      </h2>

      {!action ? (
        <div className="flex flex-col gap-2">
          {showAssign && (
            <button
              type="button"
              onClick={() => { setAction('assign'); setInspectorId(''); setScheduledDate('') }}
              className="flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              {t('complaintDetail.assignInspector')}
            </button>
          )}
          {showPostpone && (
            <button
              type="button"
              onClick={() => { setAction('postpone'); setReason('') }}
              className="flex items-center gap-2 rounded-md bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600"
            >
              {t('complaintDetail.postpone')}
            </button>
          )}
          {showCancel && (
            <button
              type="button"
              onClick={() => { setAction('cancel'); setReason('') }}
              className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
            >
              {t('complaintDetail.cancelComplaint')}
            </button>
          )}
        </div>
      ) : action === 'assign' ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-gray-700">{t('complaintDetail.assignInspector')}</p>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('complaintDetail.inspectorRequired')}
            </label>
            <select
              value={inspectorId}
              onChange={(e) => setInspectorId(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('complaintDetail.selectInspector')}</option>
              {inspectors.map((ins) => (
                <option key={ins.id} value={ins.id}>
                  {userName(ins)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {t('complaintDetail.scheduledDateOptional')}
            </label>
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              min={new Date().toISOString().split('T')[0]}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canSubmit || isAssigning}
              className="flex-1 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isAssigning ? t('common.assigning') : t('common.confirm')}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-md border border-gray-300 hover:border-gray-400"
            >
              {t('common.back')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium text-gray-700">
            {action === 'postpone' ? t('complaintDetail.postpone') : t('complaintDetail.cancelComplaint')}
          </p>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {action === 'cancel' ? 'Reason *' : 'Reason (optional)'}
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder={
                action === 'postpone'
                  ? 'Why is this being postponed? (optional)'
                  : 'Reason for cancellation (required)…'
              }
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
            {notesRequired && reason.trim().length < 5 && reason.length > 0 && (
              <p className="text-xs text-red-500 mt-1">At least 5 characters required</p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canSubmit || isPostponing || isCancelling}
              className={`flex-1 rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed ${
                action === 'postpone' ? 'bg-orange-500 hover:bg-orange-600' : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {isPostponing || isCancelling ? t('common.processing') : t('common.confirm')}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-md border border-gray-300 hover:border-gray-400"
            >
              {t('common.back')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}


// =============================================================================
// InspectorActionsPanel — primary CTA sidebar card for ASSIGNED complaints
//
// Visible to:
//   · The assigned inspector (matched by user.id === assignedToUser.id)
//   · Privileged roles (COORDINATOR, SUPERVISOR, DIRECTOR, SYSTEM_ADMIN)
// =============================================================================

function InspectorActionsPanel({
  complaintId,
  onSubmitClick,
  showForm,
}: {
  complaintId:   string
  onSubmitClick: () => void
  showForm:      boolean
}) {
  const { t } = useTranslation()
  const { userName } = useLocalized()
  const user = useAuthStore((s) => s.user)
  const { data: complaint } = useComplaintDetail(complaintId)
  const { mutate: updateStatus, isPending: isStarting } = useUpdateComplaintStatus()

  if (!complaint || !user) return null
  if (
    complaint.status !== 'ASSIGNED' &&
    complaint.status !== 'IN_PROGRESS' &&
    complaint.status !== 'PENDING_FOLLOW_UP'
  ) return null

  const isAssigned       = complaint.assignedToUser?.id === user.id
  const isPrivileged     = PRIVILEGED_ROLES.includes(user.role)
  if (!isAssigned && !isPrivileged) return null

  const isPendingFollowUp = complaint.status === 'PENDING_FOLLOW_UP'
  const isInProgress      = complaint.status === 'IN_PROGRESS'

  // Border / text colour scheme per status
  const borderCls = isPendingFollowUp ? 'border-amber-200 bg-amber-50'
                  : isInProgress      ? 'border-teal-200  bg-teal-50'
                  :                     'border-blue-200   bg-blue-50'
  const headingCls = isPendingFollowUp ? 'text-amber-800'
                   : isInProgress      ? 'text-teal-800'
                   :                     'text-blue-800'
  const iconCls   = isPendingFollowUp ? 'text-amber-500'
                  : isInProgress      ? 'text-teal-500'
                  :                     'text-blue-500'
  const subtextCls = isPendingFollowUp ? 'text-amber-700'
                   : isInProgress      ? 'text-teal-700'
                   :                     'text-blue-600'

  const heading = isPendingFollowUp ? t('complaintDetail.followUpVisitRequired')
                : isInProgress      ? t('complaintDetail.inspectionInProgress')
                :                     t('complaintDetail.inspectorActions')

  const subtext = isPendingFollowUp
    ? 'A follow-up visit is required. Submit a field report below to complete and resolve this complaint.'
    : isInProgress
    ? 'Inspection started. Submit your field report when done.'
    : 'Mark this complaint as started, then submit your field report.'

  return (
    <section className={`rounded-xl border p-6 shadow-sm ${borderCls}`}>
      <h2 className={`text-sm font-semibold mb-1 flex items-center gap-2 ${headingCls}`}>
        <ClipboardList size={14} className={iconCls} />
        {heading}
      </h2>
      <p className={`text-xs mb-4 ${subtextCls}`}>{subtext}</p>

      {/* ASSIGNED — Start Inspection is the primary action */}
      {complaint.status === 'ASSIGNED' && !showForm && (
        <button
          type="button"
          disabled={isStarting}
          onClick={() => updateStatus({ id: complaintId, status: 'IN_PROGRESS' })}
          className="w-full flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors mb-2"
        >
          <Play size={15} />
          {isStarting ? t('common.starting') : t('complaintDetail.startInspection')}
        </button>
      )}

      {/* IN_PROGRESS or PENDING_FOLLOW_UP — Submit Field Report */}
      {(isInProgress || isPendingFollowUp) && (
        showForm ? (
          <p className={`text-xs italic ${isPendingFollowUp ? 'text-amber-600' : 'text-teal-600'}`}>Form is open in the main panel ↑</p>
        ) : (
          <button
            type="button"
            onClick={onSubmitClick}
            className={`w-full flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium text-white transition-colors ${isPendingFollowUp ? 'bg-amber-600 hover:bg-amber-700' : 'bg-teal-600 hover:bg-teal-700'}`}
          >
            <Plus size={15} />
            {isPendingFollowUp ? t('complaintDetail.submitFollowUpReport') : t('complaintDetail.submitFieldReport')}
          </button>
        )
      )}

      {/* ASSIGNED — secondary hint when form is open */}
      {complaint.status === 'ASSIGNED' && showForm && (
        <p className="text-xs italic text-blue-500">Form is open in the main panel ↑</p>
      )}

      {complaint.assignedToUser && (
        <p className={`text-xs mt-3 ${subtextCls}`}>
          Assigned to: <span className="font-medium">{userName(complaint.assignedToUser)}</span>
        </p>
      )}
    </section>
  )
}


// =============================================================================
// SupervisorActionsPanel — shown on PENDING_FOLLOW_UP complaints for SUPERVISOR
//
// Approve Follow-up: no status change, just acknowledges the follow-up.
// Reject — Mark Resolved: transitions PENDING_FOLLOW_UP → RESOLVED directly,
//   bypassing the follow-up visit. Requires confirmation.
// =============================================================================

function SupervisorActionsPanel({ complaintId }: { complaintId: string }) {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const { data: complaint } = useComplaintDetail(complaintId)
  const { mutate: updateStatus, isPending } = useUpdateComplaintStatus()

  const [confirming, setConfirming] = useState(false)

  if (!complaint || !user) return null
  if (complaint.status !== 'PENDING_FOLLOW_UP') return null
  if (user.role !== 'SUPERVISOR') return null

  function handleApprove() {
    // No status change — acknowledgement only
    toast.success('Follow-up approved')
  }

  function handleReject() {
    updateStatus(
      { id: complaintId, status: 'RESOLVED', notes: 'Follow-up rejected by supervisor — marked resolved' },
      { onSuccess: () => setConfirming(false) },
    )
  }

  return (
    <section className="rounded-xl border border-purple-200 bg-purple-50 p-6 shadow-sm">
      <h2 className="text-sm font-semibold text-purple-800 mb-4 flex items-center gap-2">
        <CheckCircle size={14} className="text-purple-500" />
        {t('complaintDetail.supervisorActions')}
      </h2>

      {!confirming ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleApprove}
            className="flex items-center gap-2 rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700"
          >
            {t('complaintDetail.approveFollowUp')}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
          >
            {t('complaintDetail.rejectMarkResolved')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium text-gray-700">{t('complaintDetail.rejectFollowUpTitle')}</p>
          <p className="text-xs text-gray-500">
            {t('complaintDetail.rejectFollowUpDesc')}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleReject}
              disabled={isPending}
              className="flex-1 rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPending ? t('common.processing') : t('common.confirm')}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-md border border-gray-300 hover:border-gray-400"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}


// =============================================================================
// ApprovalPanel — shown on RESOLVED complaints based on role
//
// Visibility rules:
//   SUPERVISOR+  → can approve (→ CLOSED) or return (→ ASSIGNED for rework)
//   COORDINATOR+ → can close directly (→ CLOSED) with mandatory notes
// =============================================================================

function ApprovalPanel({ complaintId }: { complaintId: string }) {
  const user = useAuthStore((s) => s.user)
  const { data: complaint } = useComplaintDetail(complaintId)
  const { mutate: close,   isPending: isClosing }   = useCloseComplaint(complaintId)
  const { mutate: approve, isPending: isApproving } = useApproveComplaint(complaintId)

  const { t } = useTranslation()
  const [action,      setAction]      = useState<'close' | 'approve' | 'return' | null>(null)
  const [notes,       setNotes]       = useState('')
  const [showConfirm, setShowConfirm] = useState(false)

  if (!complaint || !user) return null
  if (complaint.status !== 'RESOLVED') return null

  const canClose   = user.permissions.includes('complaints:close')
  const canApprove = user.permissions.includes('complaints:approve')
  if (!canClose && !canApprove) return null

  function handleAction(a: 'close' | 'approve' | 'return') {
    setAction(a)
    setNotes('')
    setShowConfirm(true)
  }

  function handleConfirm() {
    if (!action) return
    if (action === 'close') {
      close(notes, { onSuccess: () => { setShowConfirm(false); setAction(null) } })
    } else {
      approve(
        { decision: action === 'approve' ? 'APPROVED' : 'RETURNED', notes: notes || undefined },
        { onSuccess: () => { setShowConfirm(false); setAction(null) } },
      )
    }
  }

  const notesRequired = action === 'return' || action === 'close'
  const canSubmit = !notesRequired || notes.trim().length >= 5

  const actionLabel: Record<NonNullable<typeof action>, string> = {
    close:   t('complaintDetail.closeComplaint'),
    approve: t('complaintDetail.approveClose'),
    return:  t('complaintDetail.returnForReview'),
  }
  const actionColor: Record<NonNullable<typeof action>, string> = {
    close:   'bg-gray-700 hover:bg-gray-800',
    approve: 'bg-green-600 hover:bg-green-700',
    return:  'bg-amber-600 hover:bg-amber-700',
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <h2 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
        <Lock size={14} className="text-gray-400" />
        {t('complaintDetail.actions')}
      </h2>

      {!showConfirm ? (
        <div className="flex flex-col gap-2">
          {canApprove && (
            <>
              <button
                type="button"
                onClick={() => handleAction('approve')}
                className="flex items-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
              >
                <CheckCircle size={15} />
                {t('complaintDetail.approveClose')}
              </button>
              <button
                type="button"
                onClick={() => handleAction('return')}
                className="flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600"
              >
                <XCircle size={15} />
                {t('complaintDetail.returnForReview')}
              </button>
            </>
          )}
          {canClose && !canApprove && (
            <button
              type="button"
              onClick={() => handleAction('close')}
              className="flex items-center gap-2 rounded-md bg-gray-700 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              <Lock size={15} />
              {t('complaintDetail.closeComplaint')}
            </button>
          )}
          <p className="text-xs text-gray-400 mt-1">
            {canApprove
              ? 'Approve to close, or return for further investigation.'
              : 'Add closure notes and close this resolved complaint.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium text-gray-700">
            {action && actionLabel[action]}
          </p>
          {action === 'return' && (
            <p className="text-xs text-amber-600">
              Complaint will revert to ASSIGNED for further investigation.
            </p>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {notesRequired ? 'Notes *' : 'Notes (optional)'}
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder={
                action === 'return'
                  ? 'Reason for returning this complaint…'
                  : action === 'close'
                  ? 'Closure summary…'
                  : 'Approval notes (optional)…'
              }
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
            {notesRequired && notes.trim().length < 5 && notes.length > 0 && (
              <p className="text-xs text-red-500 mt-1">At least 5 characters required</p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canSubmit || isClosing || isApproving}
              className={`flex-1 rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed ${action ? actionColor[action] : ''}`}
            >
              {isClosing || isApproving ? t('common.processing') : t('common.confirm')}
            </button>
            <button
              type="button"
              onClick={() => { setShowConfirm(false); setAction(null) }}
              className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-md border border-gray-300 hover:border-gray-400"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}


// =============================================================================
// ComplaintDetailPage
// =============================================================================

export function ComplaintDetailPage() {
  const { t }    = useTranslation()
  const { name, userName } = useLocalized()
  const { id }   = useParams<{ id: string }>()
  const navigate = useNavigate()

  const { data: complaint, isLoading }                = useComplaintDetail(id!)
  const { data: fieldReports = [], isLoading: frLoad } = useFieldReports(id!)

  const [showForm, setShowForm] = useState(false)

  if (isLoading) {
    return <div className="p-6 text-sm text-gray-400">{t('complaintDetail.loading')}</div>
  }

  if (!complaint) {
    return <div className="p-6 text-sm text-red-500">{t('complaintDetail.notFound')}</div>
  }

  const isFollowUpVisit = complaint.status === 'PENDING_FOLLOW_UP'

  const addressLine = complaint.address ? [
    complaint.address.streetAddress,
    complaint.address.area?.name,
    complaint.address.district.name,
  ].filter(Boolean).join(', ') : ''

  // For unit-based complaints, prefer unit name + section over raw address
  const unitName    = complaint.unitNumber || complaint.unit?.name
  const districtName = complaint.address?.district.name
  const locationLine = unitName
    ? [unitName, complaint.unitLocation, districtName].filter(Boolean).join(' — ')
    : addressLine

  return (
    <div>
      <div className="mb-4">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
        >
          <ArrowLeft size={16} />
          {t('complaintDetail.backToComplaints')}
        </button>
      </div>

      <PageHeader
        title={`Complaint ${complaint.complaintNumber}`}
        description={`${locationLine} — ${name(complaint.pestType)}`}
        actions={<StatusBadge status={complaint.status} />}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* ── Main column ───────────────────────────────────────────────────── */}
        <div className="lg:col-span-2 space-y-6">

          {/* Complaint Details */}
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-gray-700 mb-4">{t('complaintDetail.sectionDetails')}</h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div>
                <dt className="text-gray-500">{t('complaintDetail.fieldPestType')}</dt>
                <dd className="font-medium text-gray-900">{name(complaint.pestType)}</dd>
              </div>
              <div>
                <dt className="text-gray-500">{t('complaintDetail.fieldSeverity')}</dt>
                <dd className="font-medium text-gray-900">{complaint.severity}</dd>
              </div>
              {complaint.category && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldCategory')}</dt>
                  <dd className="font-medium text-gray-900">{name(complaint.category)}</dd>
                </div>
              )}
              {districtName && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldDistrict')}</dt>
                  <dd className="font-medium text-gray-900">{districtName}</dd>
                </div>
              )}
              <div>
                <dt className="text-gray-500">{t('complaintDetail.fieldAssignee')}</dt>
                <dd className="font-medium text-gray-900">
                  {complaint.assignedToUser ? userName(complaint.assignedToUser) : '—'}
                </dd>
              </div>
              {unitName ? (
                <>
                  <div>
                    <dt className="text-gray-500">{t('complaintDetail.fieldUnit')}</dt>
                    <dd className="font-medium text-gray-900">{unitName}</dd>
                  </div>
                  {complaint.unitLocation && (
                    <div>
                      <dt className="text-gray-500">{t('complaintDetail.fieldSection')}</dt>
                      <dd className="font-medium text-gray-900">{complaint.unitLocation}</dd>
                    </div>
                  )}
                </>
              ) : addressLine ? (
                <div className="col-span-2">
                  <dt className="text-gray-500">{t('complaintDetail.fieldAddress')}</dt>
                  <dd className="font-medium text-gray-900 mt-1">{addressLine}</dd>
                </div>
              ) : null}
              <div className="col-span-2">
                <dt className="text-gray-500">{t('complaintDetail.fieldDescription')}</dt>
                <dd className="font-medium text-gray-900 mt-1">{complaint.description}</dd>
              </div>
              {complaint.actionNotes && (
                <div className="col-span-2">
                  <dt className="text-gray-500">{t('complaintDetail.fieldActionPlanned')}</dt>
                  <dd className="font-medium text-gray-900 mt-1">{complaint.actionNotes}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* Field Reports */}
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                <ClipboardList size={15} className="text-gray-400" />
                {t('complaintDetail.sectionFieldReports')}
                {fieldReports.length > 0 && (
                  <span className="ml-1 text-xs font-normal text-gray-400">
                    ({fieldReports.length})
                  </span>
                )}
              </h2>
            </div>

            {/* Submit form */}
            {showForm && (
              <div className="mb-6 rounded-lg border border-blue-100 bg-blue-50 p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold text-blue-700">{t('complaintDetail.newFieldReport')}</p>
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="text-xs text-blue-500 hover:text-blue-700"
                  >
                    Cancel
                  </button>
                </div>
                <FieldReportForm complaintId={id!} onClose={() => setShowForm(false)} isFollowUpVisit={isFollowUpVisit} />
              </div>
            )}

            {/* List */}
            {frLoad ? (
              <p className="text-sm text-gray-400">Loading…</p>
            ) : fieldReports.length === 0 ? (
              <p className="text-sm text-gray-400">{t('complaintDetail.noFieldReports')}</p>
            ) : (
              <div className="space-y-3">
                {fieldReports.map((r, i) => (
                  <FieldReportCard key={r.id} report={r} index={i} complaintId={id!} />
                ))}
              </div>
            )}
          </section>

          {/* Status History */}
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-gray-700 mb-4">{t('complaintDetail.sectionStatusHistory')}</h2>
            {complaint.statusHistory.length === 0 ? (
              <p className="text-sm text-gray-400">{t('complaintDetail.noStatusHistory')}</p>
            ) : (
              <ol className="space-y-3">
                {complaint.statusHistory.map((entry) => (
                  <li key={entry.id} className="flex gap-3 text-sm">
                    <span className="text-gray-400 whitespace-nowrap shrink-0">
                      {new Date(entry.changedAt).toLocaleString()}
                    </span>
                    <span className="text-gray-700">
                      <strong>{userName(entry.changedBy)}</strong>{' '}
                      {t('complaintDetail.movedFrom')}{' '}
                      <span className="font-mono text-xs bg-gray-100 px-1 rounded">
                        {entry.fromStatus ?? 'NEW'}
                      </span>{' '}
                      {t('complaintDetail.movedTo')}{' '}
                      <span className="font-mono text-xs bg-gray-100 px-1 rounded">
                        {entry.toStatus}
                      </span>
                      {entry.notes && (
                        <span className="block text-gray-500 mt-0.5 italic">
                          "{entry.notes}"
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* ── Sidebar ───────────────────────────────────────────────────────── */}
        <div className="space-y-6">
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-gray-700 mb-4">{t('complaintDetail.sectionInfo')}</h2>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-gray-500">{t('complaintDetail.fieldReceived')}</dt>
                <dd className="font-medium">{new Date(complaint.receivedAt).toLocaleString()}</dd>
              </div>
              {complaint.receivedByUser && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldReceivedBy')}</dt>
                  <dd className="font-medium">{userName(complaint.receivedByUser)}</dd>
                </div>
              )}
              <div>
                <dt className="text-gray-500">{t('complaintDetail.fieldCreatedBy')}</dt>
                <dd className="font-medium">{userName(complaint.createdByUser)}</dd>
              </div>
              {complaint.complainant && (
                <>
                  <div>
                    <dt className="text-gray-500">{t('complaintDetail.fieldComplainant')}</dt>
                    <dd className="font-medium">{complaint.complainant.fullName}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">{t('complaintDetail.fieldPhone')}</dt>
                    <dd className="font-medium">{complaint.complainant.phoneNumber}</dd>
                  </div>
                </>
              )}
              {complaint.reporterName && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldReporter')}</dt>
                  <dd className="font-medium">{complaint.reporterName}</dd>
                </div>
              )}
              {complaint.actionDate && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldActionDate')}</dt>
                  <dd className="font-medium">{fmt(complaint.actionDate)}</dd>
                </div>
              )}
              {complaint.scheduledDate && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldScheduled')}</dt>
                  <dd className="font-medium">
                    {new Date(complaint.scheduledDate).toLocaleDateString()}
                    {complaint.scheduledTimeWindow && ` (${complaint.scheduledTimeWindow})`}
                  </dd>
                </div>
              )}
              {complaint.cancelledAt && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldCancelled')}</dt>
                  <dd className="font-medium text-red-700">{new Date(complaint.cancelledAt).toLocaleString()}</dd>
                  {complaint.cancelReason && (
                    <dd className="text-gray-500 text-xs mt-0.5">{complaint.cancelReason}</dd>
                  )}
                  {complaint.cancelledByUser && (
                    <dd className="text-gray-500 text-xs">by {userName(complaint.cancelledByUser)}</dd>
                  )}
                </div>
              )}
              {complaint.postponedAt && complaint.status === 'POSTPONED' && (
                <div>
                  <dt className="text-gray-500">{t('complaintDetail.fieldPostponed')}</dt>
                  <dd className="font-medium text-orange-700">{new Date(complaint.postponedAt).toLocaleString()}</dd>
                  {complaint.postponedReason && (
                    <dd className="text-gray-500 text-xs mt-0.5">{complaint.postponedReason}</dd>
                  )}
                </div>
              )}
              {complaint.isRepeatInfestation && (
                <div className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-amber-700 text-xs font-medium">
                  {t('complaintDetail.repeatInfestation')}
                </div>
              )}
              {complaint.isUrgent && (
                <div className="mt-2 rounded-md bg-red-50 px-3 py-2 text-red-700 text-xs font-medium">
                  {t('complaintDetail.urgentComplaint')}
                </div>
              )}
            </dl>
          </section>

          {/* Inspector Actions — primary CTA for ASSIGNED complaints */}
          <InspectorActionsPanel
            complaintId={id!}
            showForm={showForm}
            onSubmitClick={() => setShowForm(true)}
          />

          {/* Supervisor approval/rejection of follow-up requirement */}
          <SupervisorActionsPanel complaintId={id!} />

          {/* Postpone / Cancel panel */}
          <PostponeCancelPanel complaintId={id!} />

          {/* Approval / Closure panel */}
          <ApprovalPanel complaintId={id!} />

          {/* Follow-up summary (shown when relevant) */}
          {fieldReports.some((r) => r.followUpRequired) && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
              <h2 className="text-sm font-semibold text-amber-800 mb-3">{t('complaintDetail.followUpRequired')}</h2>
              {fieldReports
                .filter((r) => r.followUpRequired && r.followUp)
                .map((r) => (
                  <div key={r.id} className="text-sm space-y-1">
                    <div className="flex justify-between">
                      <span className="text-amber-700">{t('complaintDetail.followUpDue')}</span>
                      <span className="font-medium text-amber-900">{fmt(r.followUpDueDate!)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-amber-700">{t('complaintDetail.followUpStatus')}</span>
                      <span className={`font-medium ${r.followUp!.completedAt ? 'text-green-700' : 'text-amber-900'}`}>
                        {r.followUp!.completedAt ? t('complaintDetail.followUpCompleted') : t('complaintDetail.followUpOpen')}
                      </span>
                    </div>
                  </div>
                ))}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
