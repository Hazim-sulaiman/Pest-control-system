import type { Permission, Role } from '@/types/permissions.types'

// NOTE: This map is NOT used by the runtime permission system.
// All checks go through usePermission() → useAuthStore → JWT permissions.
// Keep in sync with packages/shared-types/src/index.ts for reference only.
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN_CLERK: [
    'complaints:create',
    'complaints:read:all',
  ],
  INSPECTOR: [
    'complaints:read:own',
    'complaints:postpone',
  ],
  COORDINATOR: [
    'complaints:create',
    'complaints:read:all',
    'complaints:assign',
    'complaints:postpone',
    'complaints:cancel',
    'complaints:close',
  ],
  SUPERVISOR: [
    'complaints:read:all',
    'complaints:assign',
    'complaints:approve',
    'complaints:postpone',
    'complaints:cancel',
    'complaints:close',
    'reports:read',
    'reports:export',
    'audit:read',
  ],
  DIRECTOR: [
    'complaints:read:all',
    'reports:read',
    'reports:export',
    'audit:read',
  ],
  SYSTEM_ADMIN: [
    'complaints:read:all',
    'users:manage',
    'settings:manage',
    'audit:read',
  ],
}

export function hasPermission(
  userPermissions: Permission[],
  permission: Permission
): boolean {
  return userPermissions.includes(permission)
}
