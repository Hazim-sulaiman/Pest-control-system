// ── API contracts shared between web and api ──────────────────────────────────

export interface ApiResponse<T> {
  success: true
  data:    T
  meta?:   PaginationMeta
}

export interface ApiError {
  success: false
  error: {
    code:     string
    message:  string
    field?:   string
    details?: unknown
  }
}

export interface PaginationMeta {
  total:      number
  page:       number
  limit:      number
  totalPages: number
}

export interface PaginatedResponse<T> {
  data:  T[]
  meta:  PaginationMeta
}

// ── Roles & permissions ───────────────────────────────────────────────────────

export type Role =
  | 'ADMIN_CLERK'
  | 'INSPECTOR'
  | 'COORDINATOR'
  | 'SUPERVISOR'
  | 'DIRECTOR'
  | 'SYSTEM_ADMIN'

export type Permission =
  | 'complaints:create'
  | 'complaints:read:all'
  | 'complaints:read:own'
  | 'complaints:assign'
  | 'complaints:postpone'
  | 'complaints:cancel'
  | 'complaints:close'
  | 'complaints:approve'
  | 'schedule:read'
  | 'schedule:manage'
  | 'reports:read'
  | 'reports:export'
  | 'users:manage'
  | 'audit:read'
  | 'settings:manage'

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN_CLERK:  ['complaints:create', 'complaints:read:all'],
  INSPECTOR:    ['complaints:read:own', 'complaints:postpone', 'schedule:read'],
  COORDINATOR:  ['complaints:create', 'complaints:read:all', 'complaints:assign',
                 'complaints:postpone', 'complaints:cancel', 'complaints:close',
                 'schedule:read', 'schedule:manage'],
  SUPERVISOR:   ['complaints:read:all', 'complaints:assign', 'complaints:approve',
                 'complaints:postpone', 'complaints:cancel', 'complaints:close',
                 'schedule:read', 'schedule:manage',
                 'reports:read', 'reports:export', 'audit:read'],
  DIRECTOR:     ['complaints:read:all', 'schedule:read', 'reports:read', 'reports:export', 'audit:read'],
  SYSTEM_ADMIN: ['complaints:read:all', 'users:manage', 'settings:manage', 'audit:read',
                 'reports:read', 'reports:export'],
}

// ── Complaint status ──────────────────────────────────────────────────────────

export type ComplaintStatus =
  | 'NEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING_FOLLOW_UP'
  | 'RESOLVED'
  | 'CLOSED'
  | 'POSTPONED'
  | 'CANCELLED'

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
