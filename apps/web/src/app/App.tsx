import { Providers }          from './Providers'
import { AppRouter }           from './Router'
import { useSessionRestore }   from '@/features/auth/hooks/useSessionRestore'

// ── Thin spinner shown while we try to restore the previous session ───────────
// Displayed for ~100–400 ms on a warm cookie; users won't notice the flash.
function SessionRestoreLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="flex items-center gap-3 text-gray-400">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-200 border-t-brand-600" />
        <span className="text-sm">Loading…</span>
      </div>
    </div>
  )
}

// Inner component — must be inside <Providers> so hooks (QueryClient, store)
// are available.
function AppWithRestore() {
  const { isRestoring } = useSessionRestore()
  if (isRestoring) return <SessionRestoreLoader />
  return <AppRouter />
}

export function App() {
  return (
    <Providers>
      <AppWithRestore />
    </Providers>
  )
}
