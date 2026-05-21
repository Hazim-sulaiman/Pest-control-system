const isDev = import.meta.env.DEV

export const logger = {
  error: (message: string, context?: unknown) => {
    console.error(`[ERROR] ${message}`, context)
    if (!isDev) {
      // TODO: send to monitoring (Sentry / custom endpoint)
      fetch('/api/logs/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, context, timestamp: new Date().toISOString() }),
      }).catch(() => {/* silently fail */})
    }
  },
  warn: (message: string, context?: unknown) => {
    if (isDev) console.warn(`[WARN] ${message}`, context)
  },
  info: (message: string, context?: unknown) => {
    if (isDev) console.info(`[INFO] ${message}`, context)
  },
}
