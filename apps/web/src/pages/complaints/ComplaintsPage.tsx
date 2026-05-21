import { useState }        from 'react'
import { useNavigate }     from 'react-router-dom'
import { useTranslation }  from 'react-i18next'
import { Plus }            from 'lucide-react'
import { useLocalized }    from '@/lib/i18n/localized'
import { PageHeader }      from '@/components/layout/PageHeader/PageHeader'
import { SearchBar }       from '@/components/ui/SearchBar/SearchBar'
import { StatusBadge }     from '@/components/ui/StatusBadge/StatusBadge'
import { useDebounce }     from '@/hooks/useDebounce'
import { usePagination }   from '@/hooks/usePagination'
import { useComplaints }   from '@/features/complaints/hooks/useComplaints'
import { usePermission }   from '@/hooks/usePermission'
import { complaintDetailPath } from '@/constants/routes'

export function ComplaintsPage() {
  const navigate    = useNavigate()
  const canCreate   = usePermission('complaints:create')
  const { t }             = useTranslation()
  const { name, userName } = useLocalized()
  const [search,     setSearch]     = useState('')
  const [workPeriod, setWorkPeriod] = useState<'DAY' | 'NIGHT' | null>(null)
  const debouncedSearch             = useDebounce(search)
  const { page, limit }             = usePagination()

  const { data, isLoading } = useComplaints({
    page, limit, search: debouncedSearch,
    ...(workPeriod ? { workPeriod } : {}),
  })

  return (
    <div>
      <PageHeader
        title={t('complaints.title')}
        description={t('complaints.subtitle')}
        actions={
          canCreate && (
            <button
              onClick={() => navigate('/complaints/new')}
              className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 transition-colors"
            >
              <Plus size={16} />
              {t('complaints.newComplaint')}
            </button>
          )
        }
      />

      <div
        className="rounded-xl border bg-white"
        style={{ borderColor: 'var(--phc-border)', boxShadow: 'var(--phc-shadow-sm)' }}
      >
        {/* Toolbar */}
        <div
          className="flex flex-wrap items-center gap-3 border-b px-4 py-3"
          style={{ borderColor: 'var(--phc-border-subtle)' }}
        >
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder={t('complaints.searchPlaceholder')}
            className="w-72"
          />
          <div className="hidden h-5 w-px bg-slate-200 sm:block" />
          {/* Work period filter */}
          <div className="flex items-center gap-1.5">
            {([
              { labelKey: 'complaints.filterAll',   value: null,    cls: 'bg-slate-100 text-slate-600 hover:bg-slate-200' },
              { labelKey: 'complaints.filterDay',   value: 'DAY'  as const, cls: 'hover:bg-amber-50 text-amber-700'  },
              { labelKey: 'complaints.filterNight', value: 'NIGHT' as const, cls: 'hover:bg-indigo-50 text-indigo-700' },
            ] as const).map(btn => {
              const isActive = workPeriod === btn.value
              const activeCls =
                btn.value === null    ? 'bg-slate-800 text-white'
                : btn.value === 'DAY'   ? 'bg-amber-500 text-white'
                :                        'bg-indigo-600 text-white'
              return (
                <button
                  key={String(btn.value)}
                  onClick={() => setWorkPeriod(workPeriod === btn.value ? null : btn.value)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isActive ? activeCls : btn.cls
                  }`}
                >
                  {t(btn.labelKey)}
                </button>
              )
            })}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                className="border-b text-left text-xs font-semibold uppercase tracking-wide"
                style={{
                  backgroundColor: 'var(--phc-bg-subtle)',
                  borderColor:     'var(--phc-border-subtle)',
                  color:           'var(--phc-text-muted)',
                }}
              >
                <th className="px-4 py-3">{t('complaints.colId')}</th>
                <th className="px-4 py-3">{t('complaints.colUnit')}</th>
                <th className="px-4 py-3">{t('complaints.colSection')}</th>
                <th className="px-4 py-3">{t('complaints.colPestType')}</th>
                <th className="px-4 py-3">{t('complaints.colSeverity')}</th>
                <th className="px-4 py-3">{t('complaints.colStatus')}</th>
                <th className="px-4 py-3">{t('complaints.colAssignee')}</th>
                <th className="px-4 py-3">{t('complaints.colReceived')}</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--phc-border-subtle)' }}>
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    {t('complaints.loading')}
                  </td>
                </tr>
              ) : !data?.data?.length ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    {t('complaints.noResults')}
                  </td>
                </tr>
              ) : (
                (data?.data ?? []).map((complaint) => (
                  <tr
                    key={complaint.id}
                    onClick={() => navigate(complaintDetailPath(complaint.id))}
                    className="cursor-pointer transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">
                      {complaint.complaintNumber}
                    </td>
                    <td className="px-4 py-3 text-gray-900">
                      {complaint.unitNumber ?? complaint.unit?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {complaint.unitLocation ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{name(complaint.pestType)}</td>
                    <td className="px-4 py-3 text-gray-700">{complaint.severity}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={complaint.status} size="sm" />
                        {complaint.latestWorkPeriod === 'DAY' && (
                          <span className="inline-flex items-center rounded-full bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
                            ☀️ Day
                          </span>
                        )}
                        {complaint.latestWorkPeriod === 'NIGHT' && (
                          <span className="inline-flex items-center rounded-full bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
                            🌙 Night
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {complaint.assignedToUser ? userName(complaint.assignedToUser) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-500">
                      {new Date(complaint.receivedAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
