export const queryKeys = {
  complaints: {
    all:          () => ['complaints'] as const,
    list:         (filters: object) => ['complaints', 'list', filters] as const,
    detail:       (id: string) => ['complaints', 'detail', id] as const,
    fieldReports: (id: string) => ['complaints', 'field-reports', id] as const,
    stats:        () => ['complaints', 'stats'] as const,
  },
  schedule: {
    all:           () => ['schedule'] as const,
    calendar:         (params: object) => ['schedule', 'calendar', params] as const,
    inspectorLoad:    (date: string, districtId?: string) =>
      ['schedule', 'inspector-load', date, districtId] as const,
    unavailability:   (inspectorId: string) => ['schedule', 'unavailability', inspectorId] as const,
    week: (date: string) => ['schedule', 'week', date] as const,
    inspector: (inspectorId: string, date: string) =>
      ['schedule', 'inspector', inspectorId, date] as const,
  },
  assignments: {
    all:  () => ['assignments'] as const,
    list: (filters: Record<string, unknown>) => ['assignments', 'list', filters] as const,
  },
  users: {
    all:    () => ['users'] as const,
    list:   (filters: Record<string, unknown>) => ['users', 'list', filters] as const,
    detail: (id: string) => ['users', 'detail', id] as const,
    me:     () => ['users', 'me'] as const,
  },
  userMgmt: {
    all:    () => ['user-mgmt'] as const,
    list:   (filters: Record<string, unknown>) => ['user-mgmt', 'list', filters] as const,
    detail: (id: string) => ['user-mgmt', 'detail', id] as const,
  },
  reports: {
    all:                  () => ['reports'] as const,
    kpis:                 (params: object) => ['reports', 'kpis', params] as const,
    complaintsByStatus:   (params: object) => ['reports', 'complaints-by-status', params] as const,
    complaintsByArea:     (params: object) => ['reports', 'complaints-by-area', params] as const,
    inspectorProductivity:(params: object) => ['reports', 'inspector-productivity', params] as const,
    responseTime:         (params: object) => ['reports', 'response-time', params] as const,
    followUpCompletion:   (params: object) => ['reports', 'follow-up-completion', params] as const,
    repeatInfestations:   (params: object) => ['reports', 'repeat-infestations', params] as const,
    workersAnalytics:      (p?: object) => ['reports', 'workers-analytics', p] as const,
    workerDetails:         (id: string, p?: object) => ['reports', 'worker-details', id, p] as const,
    workersInspectors:     (p?: object) => ['reports', 'workers-inspectors', p] as const,
    workPeriod:            () => ['reports', 'work-period'] as const,
    pestTypeAggregation:   (params: object) => ['reports', 'pest-type-aggregation', params] as const,
  },
  auditLog: {
    all:  () => ['audit-log'] as const,
    list: (filters: Record<string, unknown>) => ['audit-log', 'list', filters] as const,
  },
  notifications: {
    all: () => ['notifications'] as const,
  },
  ref: {
    districts:            () => ['ref', 'districts'] as const,
    areas:                (districtId?: string) => ['ref', 'areas', districtId] as const,
    pestTypes:            () => ['ref', 'pest-types'] as const,
    units:                () => ['ref', 'units'] as const,
    complaintCategories:  () => ['ref', 'complaint-categories'] as const,
    inspectors:           () => ['ref', 'inspectors'] as const,
    equipmentMaterials:   () => ['ref', 'equipment-materials'] as const,
  },
}
