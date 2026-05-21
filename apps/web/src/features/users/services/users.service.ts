// =============================================================================
// Users Service — apps/web/src/features/users/services/users.service.ts
// =============================================================================

import { apiClient } from '@/lib/api/client'
import { ENDPOINTS } from '@/lib/api/endpoints'
import type { User }  from '@/types/domain.types'
import type { Role }  from '@/types/permissions.types'

// ── Types ──────────────────────────────────────────────────────────────────────

export interface UserWithDistrict extends User {
  employeeId: string | null
  district:   { id: string; name: string; code: string } | null
}

export interface ListUsersParams {
  search?:   string
  role?:     Role
  isActive?: boolean
  page?:     number
  limit?:    number
}

export interface PaginatedUsers {
  data: UserWithDistrict[]
  meta: { total: number; page: number; limit: number; totalPages: number }
}

export interface CreateUserPayload {
  fullName:    string
  email:       string
  role:        Role
  districtId?: string
  employeeId?: string
}

export interface UpdateUserPayload {
  fullName?:   string
  email?:      string
  role?:       Role
  districtId?: string | null
  employeeId?: string | null
}

export interface CreateUserResult {
  user:         UserWithDistrict
  tempPassword: string
}

// ── Service ────────────────────────────────────────────────────────────────────

export const usersService = {
  list: async (params: ListUsersParams): Promise<PaginatedUsers> => {
    const query: Record<string, unknown> = { ...params }
    if (params.isActive !== undefined) query.isActive = String(params.isActive)
    const { data } = await apiClient.get(ENDPOINTS.USERS.LIST, { params: query })
    return { data: data.data, meta: data.meta }
  },

  getById: async (id: string): Promise<UserWithDistrict> => {
    const { data } = await apiClient.get(ENDPOINTS.USERS.DETAIL(id))
    return data.data
  },

  create: async (payload: CreateUserPayload): Promise<CreateUserResult> => {
    const { data } = await apiClient.post(ENDPOINTS.USERS.CREATE, payload)
    return data.data
  },

  update: async (id: string, payload: UpdateUserPayload): Promise<UserWithDistrict> => {
    const { data } = await apiClient.put(ENDPOINTS.USERS.UPDATE(id), payload)
    return data.data
  },

  deactivate: async (id: string): Promise<void> => {
    await apiClient.post(ENDPOINTS.USERS.DEACTIVATE(id))
  },

  activate: async (id: string): Promise<void> => {
    await apiClient.post(ENDPOINTS.USERS.ACTIVATE(id))
  },

  resetPassword: async (id: string): Promise<{ tempPassword: string }> => {
    const { data } = await apiClient.post(ENDPOINTS.USERS.RESET_PASSWORD(id))
    return data.data
  },
}
