import axios, { AxiosError } from 'axios'
import { CONFIG } from '@/constants/config'
import { tokenManager } from '@/lib/auth/tokenManager'
import { logger } from '@/lib/logger'

export const apiClient = axios.create({
  baseURL:          CONFIG.API_URL,
  timeout:          15_000,
  withCredentials:  true,   // send/receive httpOnly cookies cross-origin (refresh token)
  headers: { 'Content-Type': 'application/json' },
})

// ── Request: attach access token ─────────────────────────────────────────────
apiClient.interceptors.request.use((config) => {
  const token = tokenManager.getAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// ── Response: normalize errors + silent token refresh ────────────────────────
let isRefreshing = false
let pendingQueue: Array<{ resolve: (v: string) => void; reject: (e: unknown) => void }> = []

function processQueue(error: unknown, token: string | null) {
  pendingQueue.forEach(({ resolve, reject }) =>
    error ? reject(error) : resolve(token!)
  )
  pendingQueue = []
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as typeof error.config & { _retry?: boolean }

    // Never try to refresh if the failing request is an auth endpoint that
    // should not trigger a retry cycle:
    //   /refresh — would cause an infinite loop / deadlock in the pending queue
    //   /login   — a 401 here means wrong credentials, not an expired session;
    //              retrying via refresh would cause a full-page reload loop
    const isAuthBypass =
      original.url?.endsWith('/api/auth/refresh') ||
      original.url?.endsWith('/api/auth/login')

    if (error.response?.status === 401 && !original._retry && !isAuthBypass) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push({ resolve, reject })
        }).then((token) => {
          original.headers!['Authorization'] = `Bearer ${token}`
          return apiClient(original)
        })
      }

      original._retry = true
      isRefreshing = true

      try {
        const { accessToken, mustChangePassword } = await tokenManager.refresh()
        processQueue(null, accessToken)
        original.headers!['Authorization'] = `Bearer ${accessToken}`
        // If the server signals a forced password change (e.g. admin reset the
        // password while this session was active), redirect before replaying.
        if (mustChangePassword && window.location.pathname !== '/change-password') {
          window.location.href = '/change-password'
        }
        return apiClient(original)
      } catch (refreshError) {
        processQueue(refreshError, null)
        tokenManager.clear()
        window.location.href = '/login'
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    const normalized = normalizeError(error)
    logger.error('API error', normalized)
    return Promise.reject(normalized)
  }
)

function normalizeError(error: AxiosError) {
  const data = error.response?.data as Record<string, unknown> | undefined
  return {
    status:  error.response?.status ?? 0,
    code:    (data?.error as Record<string, unknown>)?.code ?? 'UNKNOWN_ERROR',
    message: (data?.error as Record<string, unknown>)?.message ?? error.message,
  }
}
