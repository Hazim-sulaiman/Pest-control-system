// =============================================================================
// User Management Page — apps/web/src/pages/users/UserManagementPage.tsx
// =============================================================================

import { useState, useCallback } from 'react'
import { useForm }               from 'react-hook-form'
import { useTranslation }        from 'react-i18next'
import {
  Search, Plus, UserCheck, UserX, Pencil, RefreshCw,
  ChevronLeft, ChevronRight, Eye, EyeOff, Copy, Check, KeyRound,
} from 'lucide-react'
import { Modal }           from '@/components/ui/Modal/Modal'
import { ConfirmDialog }   from '@/components/ui/ConfirmDialog/ConfirmDialog'
import { useDistricts }    from '@/features/ref/hooks/useRefData'
import { useAuthStore }    from '@/store/auth.store'
import {
  useUserList,
  useCreateUser,
  useUpdateUser,
  useDeactivateUser,
  useActivateUser,
  useResetPassword,
} from '@/features/users/hooks/useUsers'
import type { UserWithDistrict } from '@/features/users/services/users.service'
import type { Role }             from '@/types/permissions.types'

// ── Constants ─────────────────────────────────────────────────────────────────

const ALL_ROLES: Role[] = [
  'ADMIN_CLERK', 'INSPECTOR', 'COORDINATOR',
  'SUPERVISOR', 'DIRECTOR', 'SYSTEM_ADMIN',
]

/** Maps Role enum values to their i18n key strings */
const ROLE_LABEL_KEYS: Record<Role, string> = {
  ADMIN_CLERK:  'users.roleAdminClerk',
  INSPECTOR:    'users.roleInspector',
  COORDINATOR:  'users.roleCoordinator',
  SUPERVISOR:   'users.roleSupervisor',
  DIRECTOR:     'users.roleDirector',
  SYSTEM_ADMIN: 'users.roleSystemAdmin',
}

const ROLE_BADGE_CLASSES: Record<Role, string> = {
  ADMIN_CLERK:  'bg-gray-100 text-gray-700',
  INSPECTOR:    'bg-blue-100 text-blue-700',
  COORDINATOR:  'bg-purple-100 text-purple-700',
  SUPERVISOR:   'bg-amber-100 text-amber-700',
  DIRECTOR:     'bg-red-100 text-red-700',
  SYSTEM_ADMIN: 'bg-rose-100 text-rose-800',
}

// ── Sub-components ────────────────────────────────────────────────────────────

function RoleBadge({ role }: { role: Role }) {
  const { t } = useTranslation()
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGE_CLASSES[role]}`}>
      {t(ROLE_LABEL_KEYS[role])}
    </span>
  )
}

function UserStatusBadge({ isActive }: { isActive: boolean }) {
  const { t } = useTranslation()
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
      isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
    }`}>
      <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-green-500' : 'bg-gray-400'}`} />
      {isActive ? t('users.statusActive') : t('users.statusInactive')}
    </span>
  )
}

// ── Create User Modal ─────────────────────────────────────────────────────────

interface CreateUserFormData {
  fullName:   string
  email:      string
  role:       Role
  employeeId: string
}

interface CreateUserModalProps {
  isOpen:  boolean
  onClose: () => void
}

function CreateUserModal({ isOpen, onClose }: CreateUserModalProps) {
  const { t } = useTranslation()
  const createUser = useCreateUser()

  const [createdResult, setCreatedResult] = useState<{ user: UserWithDistrict; tempPassword: string } | null>(null)
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [copied, setCopied] = useState(false)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<CreateUserFormData>({
    defaultValues: { role: 'INSPECTOR', employeeId: '' },
  })

  const handleClose = useCallback(() => {
    reset()
    setCreatedResult(null)
    setPasswordVisible(false)
    setCopied(false)
    onClose()
  }, [reset, onClose])

  const onSubmit = async (data: CreateUserFormData) => {
    const result = await createUser.mutateAsync({
      fullName:   data.fullName,
      email:      data.email,
      role:       data.role,
      // districtId omitted — field removed from Create UI; backend defaults to null
      employeeId: data.employeeId || undefined,
    })
    setCreatedResult(result)
  }

  const copyPassword = async () => {
    if (!createdResult) return
    await navigator.clipboard.writeText(createdResult.tempPassword)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // ── Success screen ─────────────────────────────────────────────────────────
  if (createdResult) {
    return (
      <Modal
        isOpen={isOpen}
        onClose={handleClose}
        title={t('users.createdTitle')}
        footer={
          <button
            onClick={handleClose}
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            {t('users.done')}
          </button>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg bg-green-50 p-4 text-green-700">
            <UserCheck size={20} />
            <p className="text-sm font-medium">
              {t('users.createdMsg')} <strong>{createdResult.user.fullName}</strong>
            </p>
          </div>

          <div>
            <p className="mb-1 text-xs font-medium text-gray-500 uppercase tracking-wide">
              {t('users.tempPassword')}
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <span className="flex-1 font-mono text-sm text-amber-900 select-all">
                {passwordVisible ? createdResult.tempPassword : '●'.repeat(createdResult.tempPassword.length)}
              </span>
              <button
                onClick={() => setPasswordVisible(v => !v)}
                className="text-amber-600 hover:text-amber-800"
              >
                {passwordVisible ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
              <button
                onClick={copyPassword}
                className="text-amber-600 hover:text-amber-800"
              >
                {copied ? <Check size={16} className="text-green-600" /> : <Copy size={16} />}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-gray-500">
              {t('users.sharePassword')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <span className="block text-xs text-gray-500">{t('users.labelEmail')}</span>
              <span className="font-medium">{createdResult.user.email}</span>
            </div>
            <div>
              <span className="block text-xs text-gray-500">{t('users.labelRole')}</span>
              <RoleBadge role={createdResult.user.role as Role} />
            </div>
            {createdResult.user.district && (
              <div>
                <span className="block text-xs text-gray-500">{t('users.labelDistrict')}</span>
                <span className="font-medium">{createdResult.user.district.name}</span>
              </div>
            )}
          </div>
        </div>
      </Modal>
    )
  }

  // ── Form screen ────────────────────────────────────────────────────────────
  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('users.createTitle')}
      footer={
        <>
          <button
            onClick={handleClose}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSubmit(onSubmit)}
            disabled={createUser.isPending}
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {createUser.isPending ? t('users.creating') : t('users.createBtn')}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Full Name */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('users.labelFullName')} <span className="text-red-500">*</span>
          </label>
          <input
            {...register('fullName', {
              required: t('users.fullNameRequired'),
              minLength: { value: 2, message: t('users.minChars') },
            })}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            placeholder="Ahmad Al-Rashidi"
          />
          {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>}
        </div>

        {/* Email */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('users.labelEmail')} <span className="text-red-500">*</span>
          </label>
          <input
            {...register('email', {
              required: t('users.emailRequired'),
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: t('users.invalidEmail') },
            })}
            type="email"
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            placeholder="user@phc.gov"
          />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          {/* Role */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('users.labelRole')} <span className="text-red-500">*</span>
            </label>
            <select
              {...register('role', { required: true })}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              {ALL_ROLES.map(r => (
                <option key={r} value={r}>{t(ROLE_LABEL_KEYS[r])}</option>
              ))}
            </select>
          </div>

          {/* Employee ID */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('users.labelEmployeeId')}
            </label>
            <input
              {...register('employeeId')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              placeholder="EMP-0001"
            />
          </div>
        </div>

      </form>
    </Modal>
  )
}

// ── Edit User Modal ───────────────────────────────────────────────────────────

interface EditUserFormData {
  fullName:   string
  email:      string
  role:       Role
  districtId: string
  employeeId: string
}

interface EditUserModalProps {
  user:    UserWithDistrict
  isOpen:  boolean
  onClose: () => void
}

function EditUserModal({ user, isOpen, onClose }: EditUserModalProps) {
  const { t } = useTranslation()
  const { data: districtsData } = useDistricts()
  const updateUser = useUpdateUser(user.id)

  const { register, handleSubmit, formState: { errors, isDirty } } = useForm<EditUserFormData>({
    defaultValues: {
      fullName:   user.fullName,
      email:      user.email,
      role:       user.role as Role,
      districtId: user.districtId ?? '',
      employeeId: user.employeeId ?? '',
    },
  })

  const onSubmit = async (data: EditUserFormData) => {
    await updateUser.mutateAsync({
      fullName:   data.fullName,
      email:      data.email,
      role:       data.role,
      districtId: data.districtId || null,
      employeeId: data.employeeId || null,
    })
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${t('users.editTitle')} — ${user.fullName}`}
      footer={
        <>
          <button
            onClick={onClose}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSubmit(onSubmit)}
            disabled={updateUser.isPending || !isDirty}
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {updateUser.isPending ? t('common.saving') : t('common.saveChanges')}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('users.labelFullName')} <span className="text-red-500">*</span>
          </label>
          <input
            {...register('fullName', {
              required: t('users.requiredField'),
              minLength: { value: 2, message: t('users.minChars') },
            })}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
          {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('users.labelEmail')} <span className="text-red-500">*</span>
          </label>
          <input
            {...register('email', {
              required: t('users.requiredField'),
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: t('users.invalidEmail') },
            })}
            type="email"
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('users.labelRole')} <span className="text-red-500">*</span>
            </label>
            <select
              {...register('role')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              {ALL_ROLES.map(r => (
                <option key={r} value={r}>{t(ROLE_LABEL_KEYS[r])}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('users.labelEmployeeId')}
            </label>
            <input
              {...register('employeeId')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              placeholder="EMP-0001"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('users.labelDistrict')}
          </label>
          <select
            {...register('districtId')}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          >
            <option value="">{t('users.noDistrict')}</option>
            {districtsData?.map((d: { id: string; name: string }) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
      </form>
    </Modal>
  )
}

// ── User Row ──────────────────────────────────────────────────────────────────

interface UserRowProps {
  user:          UserWithDistrict
  currentUserId: string
  onEdit:        (user: UserWithDistrict) => void
  onDeactivate:  (user: UserWithDistrict) => void
  onActivate:    (user: UserWithDistrict) => void
  onReset:       (user: UserWithDistrict) => void
}

function UserRow({ user, currentUserId, onEdit, onDeactivate, onActivate, onReset }: UserRowProps) {
  const { t }   = useTranslation()
  const isSelf  = user.id === currentUserId

  return (
    <tr className="hover:bg-gray-50 transition-colors">
      <td className="px-4 py-3">
        <div>
          <p className="text-sm font-medium text-gray-900">{user.fullName}</p>
          {user.employeeId && (
            <p className="text-xs text-gray-400">{user.employeeId}</p>
          )}
        </div>
      </td>
      <td className="px-4 py-3">
        <p className="text-sm text-gray-600">{user.email}</p>
      </td>
      <td className="px-4 py-3">
        <RoleBadge role={user.role as Role} />
      </td>
      <td className="px-4 py-3">
        <span className="text-sm text-gray-600">{user.district?.name ?? '—'}</span>
      </td>
      <td className="px-4 py-3">
        <UserStatusBadge isActive={user.isActive} />
      </td>
      <td className="px-4 py-3">
        <span className="text-xs text-gray-400">
          {user.lastLogin
            ? new Date(user.lastLogin).toLocaleDateString('en-GB', {
                day: '2-digit', month: 'short', year: 'numeric',
              })
            : t('users.never')}
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1 justify-end">
          <button
            onClick={() => onEdit(user)}
            className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
            title={t('users.editTitle')}
          >
            <Pencil size={15} />
          </button>
          <button
            onClick={() => onReset(user)}
            className="rounded p-1.5 text-gray-400 hover:bg-amber-100 hover:text-amber-600 transition-colors"
            title={t('users.resetTitle')}
          >
            <KeyRound size={15} />
          </button>
          {user.isActive ? (
            <button
              onClick={() => onDeactivate(user)}
              disabled={isSelf}
              className="rounded p-1.5 text-gray-400 hover:bg-red-100 hover:text-red-600 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              title={t('users.deactivateTitle')}
            >
              <UserX size={15} />
            </button>
          ) : (
            <button
              onClick={() => onActivate(user)}
              className="rounded p-1.5 text-gray-400 hover:bg-green-100 hover:text-green-600 transition-colors"
              title={t('users.activateTitle')}
            >
              <UserCheck size={15} />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

// ── Reset Password Result Modal ───────────────────────────────────────────────

interface ResetPasswordResultProps {
  user:         UserWithDistrict
  tempPassword: string
  onClose:      () => void
}

function ResetPasswordResultModal({ user, tempPassword, onClose }: ResetPasswordResultProps) {
  const { t }     = useTranslation()
  const [visible, setVisible] = useState(false)
  const [copied,  setCopied]  = useState(false)

  const copyPassword = async () => {
    await navigator.clipboard.writeText(tempPassword)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t('users.resetTitle')}
      footer={
        <button
          onClick={onClose}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          {t('users.done')}
        </button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg bg-amber-50 p-4 text-amber-700">
          <KeyRound size={20} />
          <p className="text-sm font-medium">
            {t('users.resetMsg')} <strong>{user.fullName}</strong>
          </p>
        </div>

        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
            {t('users.tempPassword')}
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <span className="flex-1 select-all font-mono text-sm text-amber-900">
              {visible ? tempPassword : '●'.repeat(tempPassword.length)}
            </span>
            <button
              onClick={() => setVisible(v => !v)}
              className="text-amber-600 hover:text-amber-800"
            >
              {visible ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button
              onClick={copyPassword}
              className="text-amber-600 hover:text-amber-800"
            >
              {copied ? <Check size={16} className="text-green-600" /> : <Copy size={16} />}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-gray-500">
            {t('users.resetShareMsg')}
          </p>
        </div>
      </div>
    </Modal>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

const LIMIT = 20

export function UserManagementPage() {
  const { t }          = useTranslation()
  const currentUser    = useAuthStore(s => s.user)

  // ── Filters ────────────────────────────────────────────────────────────────
  const [search,       setSearch]       = useState('')
  const [roleFilter,   setRoleFilter]   = useState<Role | ''>('')
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'inactive'>('')
  const [page,         setPage]         = useState(1)

  const params = {
    ...(search ? { search } : {}),
    ...(roleFilter ? { role: roleFilter as Role } : {}),
    ...(statusFilter === 'active'   ? { isActive: true }  : {}),
    ...(statusFilter === 'inactive' ? { isActive: false } : {}),
    page,
    limit: LIMIT,
  }

  const { data, isLoading, isFetching, refetch } = useUserList(params)

  // ── Modal state ────────────────────────────────────────────────────────────
  const [showCreate,       setShowCreate]       = useState(false)
  const [editingUser,      setEditingUser]      = useState<UserWithDistrict | null>(null)
  const [deactivatingUser, setDeactivatingUser] = useState<UserWithDistrict | null>(null)
  const [activatingUser,   setActivatingUser]   = useState<UserWithDistrict | null>(null)
  const [resettingUser,    setResettingUser]     = useState<UserWithDistrict | null>(null)
  const [resetResult,      setResetResult]       = useState<{ user: UserWithDistrict; tempPassword: string } | null>(null)

  const deactivate  = useDeactivateUser()
  const activate    = useActivateUser()
  const resetPasswd = useResetPassword()

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleSearch = (value: string) => {
    setSearch(value)
    setPage(1)
  }

  const handleDeactivateConfirm = async () => {
    if (!deactivatingUser) return
    await deactivate.mutateAsync(deactivatingUser.id)
    setDeactivatingUser(null)
  }

  const handleActivateConfirm = async () => {
    if (!activatingUser) return
    await activate.mutateAsync(activatingUser.id)
    setActivatingUser(null)
  }

  const handleResetConfirm = async () => {
    if (!resettingUser) return
    const result = await resetPasswd.mutateAsync(resettingUser.id)
    setResetResult({ user: resettingUser, tempPassword: result.tempPassword })
    setResettingUser(null)
  }

  const totalPages = data?.meta.totalPages ?? 1
  const total      = data?.meta.total ?? 0

  // ── Pagination helper ──────────────────────────────────────────────────────
  const pageNumbers = (): number[] => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1)
    if (page <= 3) return [1, 2, 3, 4, 5]
    if (page >= totalPages - 2) return [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
    return [page - 2, page - 1, page, page + 1, page + 2]
  }

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('users.title')}</h1>
          <p className="mt-0.5 text-sm text-gray-500">
            {isLoading
              ? t('users.loading')
              : t('users.subtitle', { count: total })}
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 transition-colors"
        >
          <Plus size={16} />
          {t('users.newUser')}
        </button>
      </div>

      {/* ── Filters ────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-[240px] max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => handleSearch(e.target.value)}
            placeholder={t('users.searchPlaceholder')}
            className="w-full rounded-md border border-gray-300 pl-9 pr-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
        </div>

        {/* Role filter */}
        <select
          value={roleFilter}
          onChange={e => { setRoleFilter(e.target.value as Role | ''); setPage(1) }}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        >
          <option value="">{t('users.allRoles')}</option>
          {ALL_ROLES.map(r => <option key={r} value={r}>{t(ROLE_LABEL_KEYS[r])}</option>)}
        </select>

        {/* Status filter */}
        <select
          value={statusFilter}
          onChange={e => { setStatusFilter(e.target.value as '' | 'active' | 'inactive'); setPage(1) }}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
        >
          <option value="">{t('users.allStatus')}</option>
          <option value="active">{t('users.statusActive')}</option>
          <option value="inactive">{t('users.statusInactive')}</option>
        </select>

        {/* Refresh */}
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="rounded-md border border-gray-300 p-2 text-gray-500 hover:bg-gray-50 disabled:opacity-50 transition-colors"
        >
          <RefreshCw size={15} className={isFetching ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-auto rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50 sticky top-0 z-10">
            <tr>
              {[
                t('users.colName'),
                t('users.colEmail'),
                t('users.colRole'),
                t('users.colDistrict'),
                t('users.colStatus'),
                t('users.colLastLogin'),
                '',
              ].map((h, i) => (
                <th
                  key={i}
                  className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>
                  {Array.from({ length: 7 }).map((_, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-4 animate-pulse rounded bg-gray-100" style={{ width: `${60 + (j * 10) % 40}%` }} />
                    </td>
                  ))}
                </tr>
              ))
            ) : data?.data.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-16 text-center text-sm text-gray-400">
                  {t('users.noMatch')}
                </td>
              </tr>
            ) : (
              data?.data.map(user => (
                <UserRow
                  key={user.id}
                  user={user}
                  currentUserId={currentUser?.id ?? ''}
                  onEdit={setEditingUser}
                  onDeactivate={setDeactivatingUser}
                  onActivate={setActivatingUser}
                  onReset={setResettingUser}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ── Pagination ─────────────────────────────────────────────────────── */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-500">
          <span>
            {t('users.showing', {
              from: ((page - 1) * LIMIT) + 1,
              to:   Math.min(page * LIMIT, total),
              total,
            })}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-40 transition-colors"
            >
              <ChevronLeft size={16} />
            </button>
            {pageNumbers().map(pageNum => (
              <button
                key={pageNum}
                onClick={() => setPage(pageNum)}
                className={`min-w-[32px] rounded px-2 py-1 text-xs font-medium transition-colors ${
                  pageNum === page
                    ? 'bg-brand-600 text-white'
                    : 'hover:bg-gray-100 text-gray-700'
                }`}
              >
                {pageNum}
              </button>
            ))}
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-40 transition-colors"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      <CreateUserModal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
      />

      {editingUser && (
        <EditUserModal
          user={editingUser}
          isOpen={Boolean(editingUser)}
          onClose={() => setEditingUser(null)}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(deactivatingUser)}
        onClose={() => setDeactivatingUser(null)}
        onConfirm={handleDeactivateConfirm}
        title={t('users.deactivateTitle')}
        description={t('users.deactivateDesc', { name: deactivatingUser?.fullName ?? '' })}
        confirmLabel={t('users.deactivateBtn')}
        variant="danger"
        isLoading={deactivate.isPending}
      />

      <ConfirmDialog
        isOpen={Boolean(activatingUser)}
        onClose={() => setActivatingUser(null)}
        onConfirm={handleActivateConfirm}
        title={t('users.activateTitle')}
        description={t('users.activateDesc', { name: activatingUser?.fullName ?? '' })}
        confirmLabel={t('users.activateBtn')}
        variant="default"
        isLoading={activate.isPending}
      />

      <ConfirmDialog
        isOpen={Boolean(resettingUser)}
        onClose={() => setResettingUser(null)}
        onConfirm={handleResetConfirm}
        title={t('users.resetPassTitle')}
        description={t('users.resetPassDesc', { name: resettingUser?.fullName ?? '' })}
        confirmLabel={t('users.resetPassBtn')}
        variant="warning"
        isLoading={resetPasswd.isPending}
      />

      {resetResult && (
        <ResetPasswordResultModal
          user={resetResult.user}
          tempPassword={resetResult.tempPassword}
          onClose={() => setResetResult(null)}
        />
      )}
    </div>
  )
}
