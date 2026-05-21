// =============================================================================
// Card — design-token-aware surface wrapper
//
// Usage:
//   <Card>…content…</Card>
//   <Card padding="none">…table inside…</Card>
//   <Card className="extra-class">…</Card>
//
// Does NOT contain any business logic. Purely a styling shell.
// =============================================================================

import { ReactNode } from 'react'
import { clsx }      from 'clsx'

interface CardProps {
  children:   ReactNode
  /** Inner padding preset (default: 'md' = p-5) */
  padding?:   'none' | 'sm' | 'md' | 'lg'
  className?: string
}

const PADDING = {
  none: '',
  sm:   'p-4',
  md:   'p-5',
  lg:   'p-6',
} as const

export function Card({ children, padding = 'md', className }: CardProps) {
  return (
    <div
      className={clsx(
        'rounded-xl border bg-white',
        PADDING[padding],
        className,
      )}
      style={{
        borderColor: 'var(--phc-border)',
        boxShadow:   'var(--phc-shadow-sm)',
      }}
    >
      {children}
    </div>
  )
}

// ── CardHeader ────────────────────────────────────────────────────────────────
// Optional sub-component for consistent card header sections.

interface CardHeaderProps {
  title:       string
  description?: string
  actions?:    ReactNode
  className?:  string
}

export function CardHeader({ title, description, actions, className }: CardHeaderProps) {
  return (
    <div
      className={clsx(
        'flex items-start justify-between border-b px-5 py-4',
        className,
      )}
      style={{ borderColor: 'var(--phc-border-subtle)' }}
    >
      <div className="min-w-0">
        <h3
          className="text-sm font-semibold"
          style={{ color: 'var(--phc-text-primary)' }}
        >
          {title}
        </h3>
        {description && (
          <p className="mt-0.5 text-xs" style={{ color: 'var(--phc-text-muted)' }}>
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="ml-4 shrink-0 flex items-center gap-2">{actions}</div>
      )}
    </div>
  )
}
