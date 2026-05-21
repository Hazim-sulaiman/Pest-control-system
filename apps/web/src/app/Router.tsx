import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { ROUTES } from '@/constants/routes'

// Layout
import { AppShell } from '@/components/layout/AppShell/AppShell'

// Guards
import { ProtectedRoute } from '@/features/auth/components/ProtectedRoute'
import { RequirePermission } from '@/features/auth/components/RequirePermission'

// Pages
import { LoginPage }          from '@/pages/auth/LoginPage'
import { ChangePasswordPage } from '@/pages/auth/ChangePasswordPage'
import { DashboardPage } from '@/pages/dashboard/DashboardPage'
import { ComplaintsPage }    from '@/pages/complaints/ComplaintsPage'
import { NewComplaintPage }  from '@/pages/complaints/NewComplaintPage'
import { ComplaintDetailPage } from '@/pages/complaints/ComplaintDetailPage'
import { SchedulingPage } from '@/pages/scheduling/SchedulingPage'
import { AssignmentBoardPage } from '@/pages/assignments/AssignmentBoardPage'
import { ReportsPage } from '@/pages/reports/ReportsPage'
import { UserManagementPage } from '@/pages/users/UserManagementPage'
import { SettingsPage } from '@/pages/settings/SettingsPage'
import { AuditLogPage } from '@/pages/admin/AuditLogPage'
import { MyTasksPage }    from '@/pages/tasks/MyTasksPage'
import { NotFoundPage } from '@/pages/error/NotFoundPage'
import { UnauthorizedPage } from '@/pages/error/UnauthorizedPage'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public */}
        <Route path={ROUTES.LOGIN} element={<LoginPage />} />
        <Route path={ROUTES.UNAUTHORIZED} element={<UnauthorizedPage />} />

        {/* Protected — requires auth */}
        <Route element={<ProtectedRoute />}>
          {/* Password change — outside AppShell, no nav */}
          <Route path={ROUTES.CHANGE_PASSWORD} element={<ChangePasswordPage />} />

          <Route element={<AppShell />}>
            <Route path={ROUTES.DASHBOARD} element={<DashboardPage />} />

            {/* Complaints */}
            <Route path={ROUTES.COMPLAINTS} element={<ComplaintsPage />} />
            <Route
              path={ROUTES.COMPLAINT_NEW}
              element={
                <RequirePermission permission="complaints:create">
                  <NewComplaintPage />
                </RequirePermission>
              }
            />
            <Route path={ROUTES.COMPLAINT_DETAIL} element={<ComplaintDetailPage />} />

            {/* Inspector task dashboard — requires complaints:read:own (INSPECTOR only) */}
            <Route
              path={ROUTES.TASKS}
              element={
                <RequirePermission permission="complaints:read:own">
                  <MyTasksPage />
                </RequirePermission>
              }
            />

            {/* Scheduling */}
            <Route path={ROUTES.SCHEDULING} element={<SchedulingPage />} />

            {/* Assignments */}
            <Route path={ROUTES.ASSIGNMENTS} element={<AssignmentBoardPage />} />

            {/* Reports */}
            <Route
              path={ROUTES.REPORTS}
              element={
                <RequirePermission permission="reports:read">
                  <ReportsPage />
                </RequirePermission>
              }
            />

            {/* Admin */}
            <Route
              path={ROUTES.ADMIN_USERS}
              element={
                <RequirePermission permission="users:manage">
                  <UserManagementPage />
                </RequirePermission>
              }
            />
            <Route
              path={ROUTES.ADMIN_AUDIT}
              element={
                <RequirePermission permission="audit:read">
                  <AuditLogPage />
                </RequirePermission>
              }
            />
            <Route
              path={ROUTES.SETTINGS}
              element={
                <RequirePermission permission="settings:manage">
                  <SettingsPage />
                </RequirePermission>
              }
            />
          </Route>
        </Route>

        {/* Fallbacks */}
        <Route path="/" element={<Navigate to={ROUTES.DASHBOARD} replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}
