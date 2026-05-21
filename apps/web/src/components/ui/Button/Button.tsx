// =============================================================================
// Button — design-token-aware button with variant + size presets.
//
// Usage:
//   <Button>Save</Button>
//   <Button variant="ghost" size="sm" onClick={…}>Cancel</Button>
//   <Button variant="danger">Delete</Button>
//   <Button as="a" href="…">Link style</Button>
//
// Wraps existing click handlers — does NOT contain business logic.
// =============================================================================

import { ButtonHTMLAttributes, ReactNode, ElementType } from 'react'
import { clsx } from 'clsx'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
type Size    = 'xs' | 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children:   ReactNode
  variant?:   Variant
  size?:      Size
  /** Render as a different element (e.g. 'a') while keeping button styles */
  as?:        ElementType
  className?: string
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:   'bg-brand-600 text-white hover:bg-brand-700 shadow-sm',
  secondary: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 shadow-sm',
  ghost:     'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger:    'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  success:   'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
}

const SIZE_CLASSES: Record<Size, string> = {
  xs: 'px-2 py-1 text-xs gap-1',
  sm: 'px-3 py-1.5 text-xs gap-1.5',
  md: 'px-4 py-2 text-sm gap-2',
  lg: 'px-5 py-2.5 text-sm gap-2',
}

export function Button({
  children,
  variant  = 'primary',
  size     = 'md',
  as: Tag  = 'button',
  className,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <Tag
      className={clsx(
        'inline-flex items-center justify-center rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        disabled && 'pointer-events-none opacity-50',
        className,
      )}
      disabled={disabled}
      {...rest}
    >
      {children}
    </Tag>
  )
}
