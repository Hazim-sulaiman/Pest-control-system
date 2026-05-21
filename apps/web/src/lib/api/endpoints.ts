export const ENDPOINTS = {
  // Auth
  AUTH: {
    LOGIN:           '/api/auth/login',
    LOGOUT:          '/api/auth/logout',
    REFRESH:         '/api/auth/refresh',
    ME:              '/api/auth/me',
    CHANGE_PASSWORD: '/api/auth/change-password',
  },

  // Complaints
  COMPLAINTS: {
    LIST:        '/api/complaints',
    CREATE:      '/api/complaints',
    STATS:       '/api/complaints/stats',
    DETAIL:      (id: string) => `/api/complaints/${id}`,
    UPDATE:      (id: string) => `/api/complaints/${id}`,
    STATUS:      (id: string) => `/api/complaints/${id}/status`,
    ASSIGN:      (id: string) => `/api/complaints/${id}/assign`,
    CLOSE:        (id: string) => `/api/complaints/${id}/close`,
    POSTPONE:     (id: string) => `/api/complaints/${id}/postpone`,
    CANCEL:       (id: string) => `/api/complaints/${id}/cancel`,
    FIELD_REPORTS:   (id: string) => `/api/complaints/${id}/field-reports`,
    FIELD_REPORT_BY_ID: (complaintId: string, reportId: string) => `/api/complaints/${complaintId}/field-reports/${reportId}`,
    APPROVE:      (id: string) => `/api/complaints/${id}/approve`,
  },

  // Scheduling
  SCHEDULE: {
    CALENDAR:        '/api/schedule/calendar',
    INSPECTOR_LOAD:  '/api/schedule/inspectors/load',
    UNAVAILABILITY:     '/api/schedule/unavailability',
    LIST_UNAVAILABILITY: '/api/schedule/unavailability',
    DEL_UNAVAILABILITY: (id: string) => `/api/schedule/unavailability/${id}`,
    SCHEDULE:        (id: string) => `/api/complaints/${id}/schedule`,
    RESCHEDULE:      (id: string) => `/api/complaints/${id}/reschedule`,
    UNSCHEDULE:      (id: string) => `/api/complaints/${id}/unschedule`,
  },

  // Users
  USERS: {
    LIST:   '/api/users',
    CREATE: '/api/users',
    DETAIL: (id: string) => `/api/users/${id}`,
    UPDATE: (id: string) => `/api/users/${id}`,
    DEACTIVATE:     (id: string) => `/api/users/${id}/deactivate`,
    ACTIVATE:       (id: string) => `/api/users/${id}/activate`,
    RESET_PASSWORD: (id: string) => `/api/users/${id}/reset-password`,
  },

  // Reports
  REPORTS: {
    KPIS:                   '/api/reports/kpis',
    COMPLAINTS_BY_STATUS:   '/api/reports/complaints-by-status',
    COMPLAINTS_BY_AREA:     '/api/reports/complaints-by-area',
    INSPECTOR_PRODUCTIVITY: '/api/reports/inspector-productivity',
    RESPONSE_TIME:          '/api/reports/response-time',
    FOLLOW_UP_COMPLETION:   '/api/reports/follow-up-completion',
    REPEAT_INFESTATIONS:    '/api/reports/repeat-infestations',
    EXPORT:                 '/api/reports/export',
    WORKERS_ANALYTICS:      '/api/reports/workers',
    WORKER_DETAILS:         (id: string) => `/api/reports/workers/${id}/details`,
    WORKERS_INSPECTORS:     '/api/reports/workers-inspectors',
    WORK_PERIOD:            '/api/reports/work-period',
  },

  // Reference data — dropdowns for complaint form
  REF: {
    DISTRICTS:             '/api/ref/districts',
    AREAS:                 '/api/ref/areas',
    PEST_TYPES:            '/api/ref/pest-types',
    UNITS:                 '/api/ref/units',
    COMPLAINT_CATEGORIES:  '/api/ref/complaint-categories',
    INSPECTORS:            '/api/ref/inspectors',
    EQUIPMENT_MATERIALS:   '/api/ref/equipment-materials',
  },

  // Audit
  AUDIT: {
    LIST: '/api/audit',
  },

  // Workers
  WORKERS: {
    LIST:   '/api/workers',
    CREATE: '/api/workers',
  },

  // Notifications
  NOTIFICATIONS: {
    LIST:      '/api/notifications',
    MARK_READ: (id: string) => `/api/notifications/${id}/read`,
  },
} as const
