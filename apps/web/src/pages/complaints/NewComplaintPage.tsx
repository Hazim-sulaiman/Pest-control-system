// =============================================================================
// New Complaint Page — /complaints/new
//
// Four-section form:
//   1. Complainant     — who filed (optional; anonymous toggle hides fields)
//   2. Reporter        — who called in (optional; name only)
//   3. Operational     — unit (1–200 or Hospital), location, category, action
//   4. Complaint       — pest type, severity, description
//
// On submit:
//   - POST /api/complaints
//   - Navigates to /complaints/:id on success
// =============================================================================

import { useNavigate }           from 'react-router-dom'
import { useForm }               from 'react-hook-form'
import { zodResolver }           from '@hookform/resolvers/zod'
import { z }                     from 'zod'
import { toast }                 from 'sonner'
import { ArrowLeft }             from 'lucide-react'
import { useTranslation }        from 'react-i18next'
import { useLocalized }          from '@/lib/i18n/localized'

import { usePestTypes } from '@/features/ref/hooks/useRefData'
import { complaintsService }     from '@/features/complaints/services/complaints.service'
import { complaintDetailPath, ROUTES } from '@/constants/routes'

// ── Constants ─────────────────────────────────────────────────────────────────

// Fixed location options for non-Hospital units (values sent to API — keep in English)
const UNIT_LOCATIONS = [
  'External Environment',
  'Barracks / Dormitories',
  'Sanitary Facilities',
  'Kitchen',
  'Store / Shop',
  'Administrative Building',
] as const

/** Maps each unit-location value (API string) → its i18n display key */
const UNIT_LOCATION_LABEL_KEYS: Record<string, string> = {
  'External Environment':    'newComplaint.locations.externalEnvironment',
  'Barracks / Dormitories':  'newComplaint.locations.barracks',
  'Sanitary Facilities':     'newComplaint.locations.sanitary',
  'Kitchen':                 'newComplaint.locations.kitchen',
  'Store / Shop':            'newComplaint.locations.store',
  'Administrative Building': 'newComplaint.locations.administrative',
}

/** Maps severity enum → i18n display key */
const SEVERITY_LABEL_KEYS = {
  LOW:      'newComplaint.severity.low',
  MEDIUM:   'newComplaint.severity.medium',
  HIGH:     'newComplaint.severity.high',
  CRITICAL: 'newComplaint.severity.critical',
} as const

// Zod schema ─────────────────────────────────────────────────────────────────

const schema = z
  .object({
    // ── Complainant ──────────────────────────────────────────────────────────
    isAnonymous:   z.boolean(),
    fullName:      z.string().trim().max(255),
    // Exactly 8 numeric digits
    phoneNumber:   z.string().trim(),
    alternatePhone:z.string().trim().max(20).optional().or(z.literal('')),
    email:         z.string().toLowerCase().trim().optional().or(z.literal('')),
    preferredContactMethod: z
      .enum(['phone', 'email', 'in_person'])
      .default('phone'),
    complainantNotes: z.string().trim().max(1000).optional().or(z.literal('')),
    // Complainant's job title / organisational position (Phase 4C — optional)
    complainantPosition: z.string().trim().max(255).optional().or(z.literal('')),

    // ── Reporter ─────────────────────────────────────────────────────────────
    reporterName: z.string().trim().min(1, 'Staff member name is required').max(255),

    // ── Operational ──────────────────────────────────────────────────────────
    // Phase 4C: unitNumber is now REQUIRED
    unitNumber:   z.string().min(1, 'Unit is required'),
    unitLocation: z.string().optional().or(z.literal('')),
    // categoryId removed from intake form (Phase 4C)
    receivedAt:   z.string().min(1, 'Received date is required'),
    actionNotes:  z.string().trim().max(5000).optional().or(z.literal('')),

    // ── Complaint Details ─────────────────────────────────────────────────────
    pestTypeId:     z.string().min(1, 'Select a pest type'),
    // Filled only when pestTypeId points to the "Other" pest type
    customPestName: z.string().trim().max(255).optional().or(z.literal('')),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], {
      errorMap: () => ({ message: 'Select a severity level' }),
    }),
    description: z.string()
      .trim()
      .min(10, 'Description must be at least 10 characters')
      .max(5000, 'Description must be 5000 characters or fewer'),
  })
  .superRefine((data, ctx) => {
    if (!data.isAnonymous) {
      if (!data.fullName || data.fullName.length < 2) {
        ctx.addIssue({
          code:    z.ZodIssueCode.custom,
          path:    ['fullName'],
          message: 'Full name is required',
        })
      }
      if (!/^\d{8}$/.test(data.phoneNumber ?? '')) {
        ctx.addIssue({
          code:    z.ZodIssueCode.custom,
          path:    ['phoneNumber'],
          message: 'Phone number must be exactly 8 digits',
        })
      }
    }
  })

type FormValues = z.infer<typeof schema>

// ── Style constants ───────────────────────────────────────────────────────────

const SEVERITY_STYLE = {
  LOW:      { ring: 'ring-green-500',  bg: 'bg-green-50',  text: 'text-green-700'  },
  MEDIUM:   { ring: 'ring-yellow-400', bg: 'bg-yellow-50', text: 'text-yellow-700' },
  HIGH:     { ring: 'ring-orange-500', bg: 'bg-orange-50', text: 'text-orange-700' },
  CRITICAL: { ring: 'ring-red-600',    bg: 'bg-red-50',    text: 'text-red-700'    },
} as const

const inputClass =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-400'

const selectClass =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm bg-white focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-gray-50 disabled:text-gray-400'

const labelClass = 'block text-sm font-medium text-gray-700 mb-1'
const errorClass = 'mt-1 text-xs text-red-600'

// ── Component ─────────────────────────────────────────────────────────────────

export function NewComplaintPage() {
  const navigate    = useNavigate()
  const { t }       = useTranslation()
  const { name }    = useLocalized()

  // ── Reference data ─────────────────────────────────────────────────────────
  const { data: pestTypes = [], isLoading: loadingPestTypes } = usePestTypes()

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      isAnonymous:            false,
      preferredContactMethod: 'phone',
      receivedAt:             new Date().toISOString().split('T')[0],
      unitNumber:             '',   // required field — seed empty string so Zod min(1) fires correctly
    },
  })

  const isAnonymous  = watch('isAnonymous')
  const severity     = watch('severity')
  const unitNumber   = watch('unitNumber')
  const pestTypeId   = watch('pestTypeId')
  const isHospital   = unitNumber === 'Hospital'

  // Determine if the user has selected the "Other" pest type so we can
  // show the custom name input and validate it before submission.
  const otherPestType    = pestTypes.find((p) => p.name === 'Other')
  const isOtherSelected  = Boolean(otherPestType && pestTypeId === otherPestType.id)

  // ── Submit ─────────────────────────────────────────────────────────────────
  async function onSubmit(values: FormValues) {
    try {
      const result = await complaintsService.create({
        complainant: values.isAnonymous
          ? undefined
          : {
              fullName:               values.fullName,
              phoneNumber:            values.phoneNumber,
              alternatePhone:         values.alternatePhone  || undefined,
              email:                  values.email           || undefined,
              preferredContactMethod: values.preferredContactMethod,
              notes:                  values.complainantNotes || undefined,
            },
        // Phase 4C: complainant's job title (flat field on DTO; stored on complainants table)
        complainantPosition: values.isAnonymous
          ? undefined
          : (values.complainantPosition || undefined),
        pestTypeId:  values.pestTypeId,
        // Only send customPestName when "Other" is selected; the API will
        // find or create the matching pest type and use its id.
        customPestName: isOtherSelected ? (values.customPestName || undefined) : undefined,
        severity:    values.severity,
        description: values.description,
        // Operational fields
        reporterName:  values.reporterName,
        receivedAt:    new Date(values.receivedAt).toISOString(),
        unitNumber:    values.unitNumber || undefined,
        unitLocation:  values.unitLocation || undefined,
        actionNotes:   values.actionNotes  || undefined,
      })

      if (result.duplicateWarnings.length > 0) {
        toast.warning(result.duplicateWarnings[0].message, {
          duration:    8000,
          description: result.duplicateWarnings[0].data
            ?.map((d: { complaintNumber: string }) => d.complaintNumber)
            .join(', '),
        })
      }

      toast.success(`${result.complaint.complaintNumber} registered`)
      navigate(complaintDetailPath(result.complaint.id))
    } catch (err: unknown) {
      const msg = (err as { message?: string }).message ?? t('newComplaint.submitError')
      toast.error(msg)
    }
  }

  // ── Section heading helper ─────────────────────────────────────────────────
  function SectionHeading({ step, title, subtitle }: { step: string; title: string; subtitle: string }) {
    return (
      <div className="flex items-start gap-3 pb-4 border-b border-gray-100">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
          {step}
        </div>
        <div>
          <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
        </div>
      </div>
    )
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="mx-auto max-w-3xl">

      {/* Page header */}
      <div className="mb-6">
        <button
          type="button"
          onClick={() => navigate(ROUTES.COMPLAINTS)}
          className="mb-3 flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          <ArrowLeft size={15} />
          {t('newComplaint.backToComplaints')}
        </button>
        <h1 className="text-xl font-semibold text-gray-900">{t('newComplaint.title')}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {t('newComplaint.requiredNote')}
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">

        {/* ── Section 1: Complainant ─────────────────────────────────────── */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
          <SectionHeading
            step="1"
            title={t('newComplaint.complainantInfo')}
            subtitle={t('newComplaint.complainantSubtitle')}
          />

          {/* Anonymous toggle */}
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              {...register('isAnonymous')}
              className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            />
            <span className="text-sm text-gray-700">{t('newComplaint.anonymous')}</span>
          </label>

          {!isAnonymous && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Full Name */}
              <div>
                <label className={labelClass}>
                  {t('newComplaint.fields.fullName')} <span className="text-red-500">*</span>
                </label>
                <input
                  {...register('fullName')}
                  type="text"
                  placeholder={t('newComplaint.placeholders.fullName')}
                  className={inputClass}
                />
                {errors.fullName && <p className={errorClass}>{errors.fullName.message}</p>}
              </div>

              {/* Phone — exactly 8 digits */}
              <div>
                <label className={labelClass}>
                  {t('newComplaint.fields.phone')} <span className="text-red-500">*</span>
                </label>
                <input
                  {...register('phoneNumber')}
                  type="tel"
                  placeholder={t('newComplaint.placeholders.phone')}
                  maxLength={8}
                  className={inputClass}
                />
                {errors.phoneNumber && <p className={errorClass}>{errors.phoneNumber.message}</p>}
              </div>

              {/* Alternate Phone */}
              <div>
                <label className={labelClass}>{t('newComplaint.fields.alternatePhone')}</label>
                <input
                  {...register('alternatePhone')}
                  type="tel"
                  className={inputClass}
                />
              </div>

              {/* Email */}
              <div>
                <label className={labelClass}>{t('newComplaint.fields.email')}</label>
                <input
                  {...register('email')}
                  type="email"
                  className={inputClass}
                />
                {errors.email && <p className={errorClass}>{errors.email.message}</p>}
              </div>

              {/* Position (job title) */}
              <div>
                <label className={labelClass}>{t('newComplaint.fields.position')}</label>
                <input
                  {...register('complainantPosition')}
                  type="text"
                  className={inputClass}
                />
              </div>

              {/* Preferred contact method */}
              <div>
                <label className={labelClass}>{t('newComplaint.fields.preferredContact')}</label>
                <select {...register('preferredContactMethod')} className={selectClass}>
                  <option value="phone">{t('newComplaint.contact.phone')}</option>
                  <option value="email">{t('newComplaint.contact.email')}</option>
                  <option value="in_person">{t('newComplaint.contact.inPerson')}</option>
                </select>
              </div>

              {/* Complainant Notes */}
              <div className="sm:col-span-2">
                <label className={labelClass}>{t('newComplaint.fields.complainantNotes')}</label>
                <textarea
                  {...register('complainantNotes')}
                  rows={2}
                  placeholder={t('newComplaint.placeholders.complainantNotes')}
                  className={inputClass}
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Section 2: Reporter ───────────────────────────────────────── */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
          <SectionHeading
            step="2"
            title={t('newComplaint.reporterInfo')}
            subtitle={t('newComplaint.reporterSubtitle')}
          />

          <div>
            <label className={labelClass}>
              {t('newComplaint.fields.reporterName')} <span className="text-red-500">*</span>
            </label>
            <input
              {...register('reporterName')}
              type="text"
              placeholder={t('newComplaint.placeholders.reporter')}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-gray-500">
              {t('newComplaint.reporterHelper')}
            </p>
            {errors.reporterName && <p className={errorClass}>{errors.reporterName.message}</p>}
          </div>
        </div>

        {/* ── Section 3: Operational Details ───────────────────────────── */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
          <SectionHeading
            step="3"
            title={t('newComplaint.operationalDetails')}
            subtitle={t('newComplaint.operationalSubtitle')}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Unit — hardcoded 1–200 + Hospital (required since Phase 4C) */}
            <div>
              <label className={labelClass}>
                {t('newComplaint.fields.unit')} <span className="text-red-500">*</span>
              </label>
              <select
                {...register('unitNumber', {
                  onChange: () => setValue('unitLocation', ''),
                })}
                className={selectClass}
              >
                <option value="">{t('newComplaint.placeholders.unit')}</option>
                <option value="Hospital">Hospital</option>
                {Array.from({ length: 200 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={String(n)}>{n}</option>
                ))}
              </select>
              {errors.unitNumber && <p className={errorClass}>{errors.unitNumber.message}</p>}
            </div>

            {/* Location/Section — conditional on unit selection */}
            <div>
              <label className={labelClass}>{t('newComplaint.fields.location')}</label>

              {!unitNumber ? (
                <input
                  disabled
                  placeholder={t('newComplaint.placeholders.selectUnitFirst')}
                  className={inputClass}
                />
              ) : isHospital ? (
                /* Hospital → free-text */
                <input
                  {...register('unitLocation')}
                  type="text"
                  placeholder={t('newComplaint.placeholders.hospitalLocation')}
                  className={inputClass}
                />
              ) : (
                /* Numeric unit → fixed dropdown */
                <select {...register('unitLocation')} className={selectClass}>
                  <option value="">{t('newComplaint.placeholders.location')}</option>
                  {UNIT_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {t(UNIT_LOCATION_LABEL_KEYS[loc])}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Received Date */}
            <div>
              <label className={labelClass}>
                {t('newComplaint.fields.receivedDate')} <span className="text-red-500">*</span>
              </label>
              <input
                {...register('receivedAt')}
                type="date"
                max={new Date().toISOString().split('T')[0]}
                className={inputClass}
              />
              {errors.receivedAt && <p className={errorClass}>{errors.receivedAt.message}</p>}
            </div>

            {/* Action Notes */}
            <div className="sm:col-span-2">
              <label className={labelClass}>{t('newComplaint.fields.actionNotes')}</label>
              <textarea
                {...register('actionNotes')}
                rows={3}
                placeholder={t('newComplaint.placeholders.actionNotes')}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* ── Section 4: Complaint Details ──────────────────────────────── */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
          <SectionHeading
            step="4"
            title={t('newComplaint.complaintDetails')}
            subtitle={t('newComplaint.complaintDetailsSubtitle')}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Pest Type */}
            <div className="sm:col-span-2">
              <label className={labelClass}>
                {t('newComplaint.fields.pestType')} <span className="text-red-500">*</span>
              </label>
              <select
                {...register('pestTypeId')}
                className={selectClass}
                disabled={loadingPestTypes}
              >
                <option value="">
                  {loadingPestTypes ? t('common.loading') : t('newComplaint.placeholders.pestType')}
                </option>
                {pestTypes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {name(p)}
                  </option>
                ))}
              </select>
              {errors.pestTypeId && <p className={errorClass}>{errors.pestTypeId.message}</p>}
            </div>

            {/* Custom pest name — shown only when "Other" is selected */}
            {isOtherSelected && (
              <div className="sm:col-span-2">
                <label className={labelClass}>
                  {t('newComplaint.fields.customPestName')} <span className="text-red-500">*</span>
                </label>
                <input
                  {...register('customPestName', {
                    validate: (value) => {
                      if (!isOtherSelected) return true
                      const trimmed = (value ?? '').trim()
                      if (trimmed.length < 2) return t('newComplaint.customPestNameRequired')
                      return true
                    },
                  })}
                  type="text"
                  placeholder={t('newComplaint.placeholders.customPestName')}
                  className={inputClass}
                  autoFocus
                />
                {errors.customPestName && (
                  <p className={errorClass}>{errors.customPestName.message}</p>
                )}
              </div>
            )}

            {/* Severity — styled toggle buttons */}
            <div className="sm:col-span-2">
              <label className={labelClass}>
                {t('newComplaint.fields.severity')} <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-1">
                {(Object.keys(SEVERITY_STYLE) as Array<keyof typeof SEVERITY_STYLE>).map((level) => {
                  const style    = SEVERITY_STYLE[level]
                  const selected = severity === level
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setValue('severity', level, { shouldValidate: true })}
                      className={[
                        'rounded-md px-4 py-1.5 text-sm font-medium border transition-all',
                        selected
                          ? `${style.bg} ${style.text} ${style.ring} ring-2 border-transparent`
                          : 'border-gray-300 text-gray-600 bg-white hover:bg-gray-50',
                      ].join(' ')}
                    >
                      {t(SEVERITY_LABEL_KEYS[level])}
                    </button>
                  )
                })}
              </div>
              {errors.severity && <p className={errorClass}>{errors.severity.message}</p>}
            </div>

            {/* Description */}
            <div className="sm:col-span-2">
              <label className={labelClass}>
                {t('newComplaint.fields.description')} <span className="text-red-500">*</span>
              </label>
              <textarea
                {...register('description')}
                rows={4}
                placeholder={t('newComplaint.placeholders.description')}
                className={inputClass}
              />
              {errors.description && <p className={errorClass}>{errors.description.message}</p>}
            </div>
          </div>
        </div>

        {/* ── Action buttons ────────────────────────────────────────────── */}
        <div className="flex items-center justify-end gap-3 pb-8">
          <button
            type="button"
            onClick={() => navigate(ROUTES.COMPLAINTS)}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-md bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60 transition-colors"
          >
            {isSubmitting ? t('newComplaint.registering') : t('newComplaint.submit')}
          </button>
        </div>
      </form>
    </div>
  )
}
