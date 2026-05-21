export const CONFIG = {
  API_URL:        import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
  APP_NAME:       'PHC Complaint Tracking System',
  APP_SHORT_NAME: 'PHC-CTS',
  DEFAULT_PAGE_SIZE: 25,
  MAX_FILE_SIZE_MB:  10,
} as const
