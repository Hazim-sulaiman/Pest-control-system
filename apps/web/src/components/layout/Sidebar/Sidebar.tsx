import { NavLink }        from 'react-router-dom'
import {
  LayoutDashboard, ClipboardList, CalendarDays,
  Briefcase, BarChart2, UserCog, FileText,
  SlidersHorizontal, ChevronLeft, Bug, CheckSquare,
} from 'lucide-react'
import { clsx }            from 'clsx'
import { useTranslation }  from 'react-i18next'
import { useUIStore }      from '@/store/ui.store'
import { usePermission }   from '@/hooks/usePermission'
import { ROUTES }          from '@/constants/routes'

interface NavItem {
  label:      string
  path:       string
  icon:       React.ElementType
  permission?: Parameters<typeof usePermission>[0]
}

// label values are i18n keys — resolved via t(item.label) in SidebarLink
const TOP_NAV: NavItem[] = [
  { label: 'nav.dashboard',  path: ROUTES.DASHBOARD,   icon: LayoutDashboard },
  { label: 'nav.complaints', path: ROUTES.COMPLAINTS,  icon: ClipboardList },
  // My Tasks — visible only to INSPECTOR (complaints:read:own is exclusive to that role)
  { label: 'nav.myTasks',    path: ROUTES.TASKS,       icon: CheckSquare, permission: 'complaints:read:own' },
  { label: 'nav.scheduling', path: ROUTES.SCHEDULING,  icon: CalendarDays, permission: 'schedule:read' },
  { label: 'nav.fieldOps',   path: ROUTES.ASSIGNMENTS, icon: Briefcase, permission: 'complaints:assign' },
  { label: 'nav.reports',    path: ROUTES.REPORTS,     icon: BarChart2, permission: 'reports:read' },
]

const ADMIN_NAV: NavItem[] = [
  { label: 'nav.users',    path: ROUTES.ADMIN_USERS, icon: UserCog,          permission: 'users:manage' },
  { label: 'nav.auditLog', path: ROUTES.ADMIN_AUDIT, icon: FileText,         permission: 'audit:read' },
  { label: 'nav.settings', path: ROUTES.SETTINGS,    icon: SlidersHorizontal,permission: 'settings:manage' },
]

export function Sidebar() {
  const collapsed   = useUIStore((s) => s.sidebarCollapsed)
  const toggle      = useUIStore((s) => s.toggleSidebar)
  const { t }       = useTranslation()

  return (
    <aside
      className={clsx(
        'phc-sidebar fixed inset-y-0 left-0 z-30 flex flex-col transition-all duration-200',
        collapsed ? 'w-16' : 'w-64',
      )}
      style={{ backgroundColor: 'var(--phc-sidebar-bg)' }}
    >
      {/* ── Brand ────────────────────────────────────────────────────────── */}
      <div
        className="flex h-14 shrink-0 items-center gap-2 px-3"
        style={{ borderBottom: '1px solid var(--phc-sidebar-divider)' }}
      >
        <div
          className={clsx(
            'flex shrink-0 items-center justify-center rounded-lg bg-brand-600',
            collapsed ? 'mx-auto h-8 w-8' : 'h-7 w-7',
          )}
        >
          <Bug size={collapsed ? 16 : 14} className="text-white" />
        </div>

        {!collapsed && (
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold tracking-wide text-white leading-none">PHC-CTS</p>
            <p className="mt-0.5 text-[10px] leading-none" style={{ color: 'var(--phc-sidebar-text)' }}>
              {t('nav.pestControlSystem')}
            </p>
          </div>
        )}

        {!collapsed && (
          <button
            onClick={toggle}
            className="shrink-0 rounded-md p-1.5 transition-colors hover:bg-white/10"
            style={{ color: 'var(--phc-sidebar-text)' }}
            aria-label={t('nav.collapse')}
          >
            <ChevronLeft size={16} />
          </button>
        )}
      </div>

      {/* Expand toggle — only shown when collapsed */}
      {collapsed && (
        <div className="flex justify-center pt-2">
          <button
            onClick={toggle}
            className="rounded-md p-1.5 transition-colors hover:bg-white/10"
            style={{ color: 'var(--phc-sidebar-text)' }}
            aria-label={t('nav.expand')}
          >
            <ChevronLeft size={16} className="rotate-180" />
          </button>
        </div>
      )}

      {/* ── Navigation ───────────────────────────────────────────────────── */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
        {TOP_NAV.map((item) => (
          <SidebarLink key={item.path} item={item} collapsed={collapsed} />
        ))}

        <div className="my-2 mx-1 border-t" style={{ borderColor: 'var(--phc-sidebar-divider)' }} />

        {!collapsed && (
          <p
            className="px-3 py-1 text-[10px] font-semibold uppercase tracking-widest"
            style={{ color: 'var(--phc-sidebar-text)' }}
          >
            {t('nav.admin')}
          </p>
        )}

        {ADMIN_NAV.map((item) => (
          <SidebarLink key={item.path} item={item} collapsed={collapsed} />
        ))}
      </nav>
    </aside>
  )
}

function SidebarLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const { t }  = useTranslation()
  const allowed = !item.permission || usePermission(item.permission)
  if (!allowed) return null

  const label = t(item.label)   // resolves i18n key → localised string

  return (
    <NavLink
      to={item.path}
      end={item.path === ROUTES.DASHBOARD}
      className={({ isActive }) =>
        clsx(
          'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-brand-600 text-white shadow-sm'
            : 'hover:bg-white/10 hover:text-white',
        )
      }
      style={({ isActive }) => isActive ? {} : { color: 'var(--phc-sidebar-text)' }}
      title={collapsed ? label : undefined}
    >
      <item.icon size={17} className="shrink-0" />
      {!collapsed && <span>{label}</span>}
    </NavLink>
  )
}
