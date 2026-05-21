export const ROUTES = {
  LOGIN:           '/login',
  CHANGE_PASSWORD: '/change-password',
  UNAUTHORIZED:    '/403',
  DASHBOARD:       '/',
  COMPLAINTS:        '/complaints',
  COMPLAINT_NEW:     '/complaints/new',
  COMPLAINT_DETAIL:  '/complaints/:id',
  SCHEDULING:      '/scheduling',
  ASSIGNMENTS:     '/assignments',
  REPORTS:         '/reports',
  TASKS:           '/tasks',
  ADMIN_USERS:     '/admin/users',
  ADMIN_AUDIT:     '/admin/audit',
  SETTINGS:        '/admin/settings',
} as const

export function complaintDetailPath(id: string) {
  return `/complaints/${id}`
}
