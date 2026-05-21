import { ReactNode } from 'react'

interface PageHeaderProps {
  title:       string
  description?: string
  actions?:    ReactNode
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1
          className="text-xl font-bold leading-tight"
          style={{ color: 'var(--phc-text-primary)' }}
        >
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm" style={{ color: 'var(--phc-text-muted)' }}>
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </div>
  )
}
