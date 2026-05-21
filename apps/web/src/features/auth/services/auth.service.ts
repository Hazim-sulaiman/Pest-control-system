import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'
import type { AuthUser } from '@/types/domain.types'
import type { ApiResponse } from '@/types/api.types'

interface LoginDto {
  email:    string
  password: string
}

interface LoginResponse {
  accessToken: string
  user:        AuthUser   // includes mustChangePassword
}

interface ChangePasswordDto {
  currentPassword: string
  newPassword:     string
}

export const authService = {
  login: (data: LoginDto): Promise<LoginResponse> =>
    apiClient
      .post<ApiResponse<LoginResponse>>(ENDPOINTS.AUTH.LOGIN, data)
      .then((r) => r.data.data),

  logout: (): Promise<void> =>
    apiClient.delete(ENDPOINTS.AUTH.LOGOUT).then(() => undefined),

  me: (): Promise<AuthUser> =>
    apiClient
      .get<ApiResponse<AuthUser>>(ENDPOINTS.AUTH.ME)
      .then((r) => r.data.data),

  changePassword: (data: ChangePasswordDto): Promise<void> =>
    apiClient
      .post(ENDPOINTS.AUTH.CHANGE_PASSWORD, data)
      .then(() => undefined),
}
