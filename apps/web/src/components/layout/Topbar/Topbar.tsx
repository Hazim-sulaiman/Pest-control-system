import { LogOut, User }    from 'lucide-react'
import { useAuthStore }    from '@/store/auth.store'
import { tokenManager }    from '@/lib/auth/tokenManager'
import { useNavigate }     from 'react-router-dom'
import { useTranslation }  from 'react-i18next'
import { ROUTES }          from '@/constants/routes'
import { NotificationBell } from './NotificationBell'

// ── Topbar ────────────────────────────────────────────────────────────────────

export function Topbar() {
  const user     = useAuthStore((s) => s.user)
  const clear    = useAuthStore((s) => s.clearSession)
  const navigate = useNavigate()

  // i18n — drives both text AND document direction
  const { t, i18n } = useTranslation()
  const currentLang  = i18n.language as 'en' | 'ar'

  function handleLogout() {
    tokenManager.clear()
    clear()
    navigate(ROUTES.LOGIN)
  }

  // Switch language, flip dir, persist to localStorage
  async function toggleLang() {
    const next = currentLang === 'en' ? 'ar' : 'en'
    await i18n.changeLanguage(next)
    localStorage.setItem('phc-lang', next)
    document.documentElement.dir  = next === 'ar' ? 'rtl' : 'ltr'
    document.documentElement.lang = next
  }

  return (
    <header
      className="flex h-14 shrink-0 items-center justify-between border-b bg-white px-6"
      style={{ borderColor: 'var(--phc-border)' }}
    >
      {/* Left — app title */}
      <p className="text-sm font-semibold" style={{ color: 'var(--phc-text-secondary)' }}>
        {t('topbar.title')}
      </p>

      {/* Right — actions */}
      <div className="flex items-center gap-2">

        {/* Language toggle: shows the language you will SWITCH TO */}
        <button
          onClick={toggleLang}
          className="flex h-7 items-center justify-center rounded-full border px-2.5 text-xs font-semibold transition-colors hover:bg-slate-50"
          style={{ borderColor: 'var(--phc-border)', color: 'var(--phc-text-secondary)' }}
          aria-label="Toggle language"
        >
          {currentLang === 'en' ? 'AR' : 'EN'}
        </button>

        {/* Notification bell */}
        <NotificationBell />

        {/* Divider */}
        <div className="h-6 w-px bg-slate-200 mx-1" />

        {/* User badge */}
        <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--phc-text-secondary)' }}>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-white text-xs font-bold">
            {user?.fullName?.charAt(0).toUpperCase() ?? <User size={14} />}
          </div>
          <div className="hidden md:block leading-tight">
            <p className="font-semibold text-xs" style={{ color: 'var(--phc-text-primary)' }}>
              {user?.fullName}
            </p>
            <p className="text-[10px]" style={{ color: 'var(--phc-text-muted)' }}>
              {user?.role.replace(/_/g, ' ')}
            </p>
          </div>
        </div>

        {/* Logout */}
        <button
          onClick={handleLogout}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-red-50 hover:text-red-600"
          style={{ color: 'var(--phc-text-muted)' }}
        >
          <LogOut size={14} />
          <span className="hidden md:block">{t('topbar.logout')}</span>
        </button>
      </div>
    </header>
  )
}
