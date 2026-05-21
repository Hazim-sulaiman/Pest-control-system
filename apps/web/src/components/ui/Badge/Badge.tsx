// =============================================================================
// Badge — generic pill label for status, severity, work period, etc.
//
// Usage:
//   <Badge variant="success">Resolved</Badge>
//   <Badge variant="danger" size="sm">CRITICAL</Badge>
//   <Badge color={{ bg: '#fef3c7', text: '#92400e' }}>Custom</Badge>
//
// This is an ADDITION to the existing StatusBadge component.
// StatusBadge is not removed or changed.
// =============================================================================

import { ReactNode } from 'react'
import { clsx }      from 'clsx'

type Variant =
  | 'default'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'amber'
  | 'indigo'
  | 'neutral'

type Size = 'xs' | 'sm' | 'md'

interface BadgeProps {
  children:   ReactNode
  variant?:   Variant
  size?:      Size
  /** Override background + text colors with explicit CSS values */
  color?:     { bg: string; text: string; border?: string }
  className?: string
}

const VARIANT_CLASSES: Record<Variant, string> = {
  default: 'bg-slate-100 text-slate-600 border-slate-200',
  primary: 'bg-sky-100 text-sky-700 border-sky-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  danger:  'bg-red-50 text-red-600 border-red-200',
  info:    'bg-blue-50 text-blue-700 border-blue-200',
  amber:   'bg-amber-50 text-amber-700 border-amber-200',
  indigo:  'bg-indigo-50 text-indigo-700 border-indigo-200',
  neutral: 'bg-gray-100 text-gray-600 border-gray-200',
}

const SIZE_CLASSES: Record<Size, string> = {
  xs: 'px-1.5 py-0.5 text-[10px]',
  sm: 'px-2 py-0.5 text-xs',
  md: 'px-2.5 py-1 text-xs',
}

export function Badge({
  children,
  variant = 'default',
  size = 'sm',
  color,
  className,
}: BadgeProps) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full border font-medium',
        !color && VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      style={
        color
          ? { backgroundColor: color.bg, color: color.text, borderColor: color.border ?? 'transparent' }
          : undefined
      }
    >
      {children}
    </span>
  )
}
