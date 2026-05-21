import { useAuthStore } from '@/store/auth.store'
import type { Permission } from '@/types/permissions.types'

export function usePermission(permission: Permission): boolean {
  return useAuthStore((s) => s.permissions.includes(permission))
}

export function useAnyPermission(permissions: Permission[]): boolean {
  return useAuthStore((s) =>
    permissions.some((p) => s.permissions.includes(p))
  )
}
