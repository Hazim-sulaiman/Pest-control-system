import { Outlet } from 'react-router-dom'
import { Sidebar } from '../Sidebar/Sidebar'
import { Topbar } from '../Topbar/Topbar'
import { useUIStore } from '@/store/ui.store'
import { clsx } from 'clsx'

export function AppShell() {
  const collapsed = useUIStore((s) => s.sidebarCollapsed)

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--phc-bg-app)' }}>
      <Sidebar />

      {/* Main column — phc-main-* classes enable RTL flip via tokens.css */}
      <div
        className={clsx(
          'flex flex-col flex-1 overflow-hidden transition-all duration-200',
          collapsed
            ? 'ml-16 phc-main-collapsed'
            : 'ml-64 phc-main-expanded',
        )}
      >
        <Topbar />
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
