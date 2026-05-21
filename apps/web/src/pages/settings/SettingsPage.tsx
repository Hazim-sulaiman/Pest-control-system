import { useTranslation } from 'react-i18next'
import { PageHeader }     from '@/components/layout/PageHeader/PageHeader'

export function SettingsPage() {
  const { t } = useTranslation()
  return (
    <div>
      <PageHeader
        title={t('settings.title')}
        description={t('settings.description')}
      />
      <div className="rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-sm">
        <p className="text-sm text-gray-400">{t('settings.comingSoon')}</p>
      </div>
    </div>
  )
}
