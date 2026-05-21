// =============================================================================
// User Management Hooks — apps/web/src/features/users/hooks/useUsers.ts
// =============================================================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { queryKeys } from '@/constants/queryKeys'
import {
  usersService,
  type ListUsersParams,
  type CreateUserPayload,
  type UpdateUserPayload,
} from '../services/users.service'

// ── useUserList ────────────────────────────────────────────────────────────────

export function useUserList(params: ListUsersParams) {
  return useQuery({
    queryKey: queryKeys.userMgmt.list(params as Record<string, unknown>),
    queryFn:  () => usersService.list(params),
    staleTime: 30 * 1000,
  })
}

// ── useUserDetail ──────────────────────────────────────────────────────────────

export function useUserDetail(id: string | null) {
  return useQuery({
    queryKey: queryKeys.userMgmt.detail(id ?? ''),
    queryFn:  () => usersService.getById(id!),
    enabled:  Boolean(id),
    staleTime: 30 * 1000,
  })
}

// ── useCreateUser ──────────────────────────────────────────────────────────────

export function useCreateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateUserPayload) => usersService.create(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.userMgmt.all() })
      toast.success('User created successfully')
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message ?? 'Failed to create user'
      toast.error(msg)
    },
  })
}

// ── useUpdateUser ──────────────────────────────────────────────────────────────

export function useUpdateUser(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdateUserPayload) => usersService.update(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.userMgmt.all() })
      qc.invalidateQueries({ queryKey: queryKeys.userMgmt.detail(id) })
      toast.success('User updated')
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message ?? 'Failed to update user'
      toast.error(msg)
    },
  })
}

// ── useDeactivateUser ─────────────────────────────────────────────────────────

export function useDeactivateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => usersService.deactivate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.userMgmt.all() })
      toast.success('User deactivated')
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message ?? 'Failed to deactivate user'
      toast.error(msg)
    },
  })
}

// ── useActivateUser ───────────────────────────────────────────────────────────

export function useActivateUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => usersService.activate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.userMgmt.all() })
      toast.success('User activated')
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message ?? 'Failed to activate user'
      toast.error(msg)
    },
  })
}

// ── useResetPassword ──────────────────────────────────────────────────────────

export function useResetPassword() {
  return useMutation({
    mutationFn: (id: string) => usersService.resetPassword(id),
    // No toast here — caller shows the temp password modal instead
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message ?? 'Failed to reset password'
      toast.error(msg)
    },
  })
}
