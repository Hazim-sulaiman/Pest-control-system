import { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { usePermission } from '@/hooks/usePermission'
import type { Permission } from '@/types/permissions.types'
import { ROUTES } from '@/constants/routes'

interface RequirePermissionProps {
  permission: Permission
  children:   ReactNode
}

export function RequirePermission({ permission, children }: RequirePermissionProps) {
  const allowed = usePermission(permission)
  if (!allowed) return <Navigate to={ROUTES.UNAUTHORIZED} replace />
  return <>{children}</>
}
