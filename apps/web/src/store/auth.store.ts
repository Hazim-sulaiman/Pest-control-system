import { create } from 'zustand'
import type { AuthUser } from '@/types/domain.types'
import type { Permission } from '@/types/permissions.types'

interface AuthStore {
  user:               AuthUser | null
  permissions:        Permission[]
  isAuthenticated:    boolean
  mustChangePassword: boolean
  setUser:            (user: AuthUser) => void
  clearSession:       () => void
  clearMustChange:    () => void
}

export const useAuthStore = create<AuthStore>((set) => ({
  user:               null,
  permissions:        [],
  isAuthenticated:    false,
  mustChangePassword: false,

  setUser: (user) => {
    // Mark that a session exists so useSessionRestore knows to attempt
    // a silent refresh on the next page load.
    localStorage.setItem('phc_has_session', '1')
    set({
      user,
      permissions:        user.permissions as Permission[],
      isAuthenticated:    true,
      mustChangePassword: user.mustChangePassword ?? false,
    })
  },

  clearSession: () => {
    localStorage.removeItem('phc_has_session')
    set({ user: null, permissions: [], isAuthenticated: false, mustChangePassword: false })
  },

  // Called after a successful password change — clears the flag without
  // ending the session so the user is taken directly to the dashboard.
  clearMustChange: () =>
    set(state => ({
      mustChangePassword: false,
      user: state.user ? { ...state.user, mustChangePassword: false } : null,
    })),
}))
