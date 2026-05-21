// =============================================================================
// useSessionRestore — apps/web/src/features/auth/hooks/useSessionRestore.ts
//
// Runs once on app mount. Attempts a silent token refresh (using the httpOnly
// cookie) then fetches the user profile to rehydrate the auth store.
//
// SUCCESS: token stored in memory, user loaded → session restored silently.
// FAILURE: cookie missing/expired → store stays empty → ProtectedRoute
//          redirects to /login naturally; no forced navigation here.
// =============================================================================

import { useEffect, useState } from 'react'
import { tokenManager }        from '@/lib/auth/tokenManager'
import { authService }         from '@/features/auth/services/auth.service'
import { useAuthStore }        from '@/store/auth.store'

export function useSessionRestore(): { isRestoring: boolean } {
  const [isRestoring, setIsRestoring] = useState(true)

  useEffect(() => {
    // Already hydrated (e.g. HMR, or re-mount after login) — skip.
    if (useAuthStore.getState().isAuthenticated) {
      setIsRestoring(false)
      return
    }

    // No prior session recorded — the refresh cookie won't exist, so skip
    // the network call entirely and show the login form immediately.
    if (!localStorage.getItem('phc_has_session')) {
      setIsRestoring(false)
      return
    }

    let cancelled = false

    async function restore() {
      try {
        // 1. Exchange cookie for a fresh access token.
        //    tokenManager stores it in memory on success.
        const { mustChangePassword } = await tokenManager.refresh()

        // 2. Fetch the full user profile (permissions, role, etc.)
        const user = await authService.me()

        if (cancelled) return

        // 3. Hydrate the store — setUser also sets mustChangePassword from user
        //    object; the flag from the refresh response is an early signal but
        //    the canonical value comes from /me.
        useAuthStore.getState().setUser({ ...user, mustChangePassword })
      } catch {
        // Silent failure — no token / expired cookie.
        // ProtectedRoute will redirect to /login when isRestoring becomes false.
      } finally {
        if (!cancelled) setIsRestoring(false)
      }
    }

    restore()

    return () => { cancelled = true }
  }, []) // run once on mount only

  return { isRestoring }
}
