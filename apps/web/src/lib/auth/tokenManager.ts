import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'

// Access token lives in memory only — never localStorage (XSS protection)
let _accessToken: string | null = null

export interface RefreshResponse {
  accessToken:        string
  mustChangePassword: boolean
}

export const tokenManager = {
  getAccessToken: () => _accessToken,

  setAccessToken: (token: string) => {
    _accessToken = token
  },

  clear: () => {
    _accessToken = null
  },

  refresh: async (): Promise<RefreshResponse> => {
    // Refresh token is in an httpOnly cookie — sent automatically
    const res = await apiClient.post<{ data: RefreshResponse }>(
      ENDPOINTS.AUTH.REFRESH
    )
    const { accessToken, mustChangePassword } = res.data.data
    _accessToken = accessToken
    return { accessToken, mustChangePassword }
  },
}
