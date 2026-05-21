import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'
import type { ComplaintStatus } from '@/types/domain.types'

const STATUS_CLASS: Record<ComplaintStatus, string> = {
  NEW:               'bg-blue-50    text-blue-700    ring-blue-600/20',
  ASSIGNED:          'bg-indigo-50  text-indigo-700  ring-indigo-600/20',
  IN_PROGRESS:       'bg-teal-50    text-teal-700    ring-teal-600/20',
  PENDING_FOLLOW_UP: 'bg-amber-50   text-amber-700   ring-amber-600/20',
  RESOLVED:          'bg-green-50   text-green-700   ring-green-600/20',
  CLOSED:            'bg-gray-100   text-gray-700    ring-gray-600/20',
  POSTPONED:         'bg-orange-50  text-orange-700  ring-orange-600/20',
  CANCELLED:         'bg-red-50     text-red-700     ring-red-600/20',
}

interface StatusBadgeProps {
  status: ComplaintStatus
  size?:  'sm' | 'md'
}

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const { t } = useTranslation()
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full font-medium ring-1 ring-inset',
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs',
        STATUS_CLASS[status]
      )}
    >
      {t(`status.${status}`)}
    </span>
  )
}
