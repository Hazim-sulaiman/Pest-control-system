// =============================================================================
// User Management Service — apps/api/src/modules/users/users.service.ts
// =============================================================================

import { db } from '../../lib/prisma'
import { hashPassword, generateRawToken } from '../../lib/hash'

// ── resetPassword ─────────────────────────────────────────────────────────────
import type { ListUsersQuery, CreateUserBody, UpdateUserBody } from './users.schema'

// ── Shared select for list + detail responses ─────────────────────────────────

const userSelect = {
  id:         true,
  employeeId: true,
  fullName:   true,
  fullNameAr: true,
  email:      true,
  role:       true,
  districtId: true,
  isActive:   true,
  lastLoginAt: true,
  createdAt:  true,
  district:   { select: { id: true, name: true, code: true } },
} as const

// ── listUsers ─────────────────────────────────────────────────────────────────

export async function listUsers(query: ListUsersQuery) {
  const { search, role, isActive, page, limit } = query

  const where = {
    ...(search ? {
      OR: [
        { fullName:   { contains: search, mode: 'insensitive' as const } },
        { email:      { contains: search, mode: 'insensitive' as const } },
        { employeeId: { contains: search, mode: 'insensitive' as const } },
      ],
    } : {}),
    ...(role     !== undefined ? { role }     : {}),
    ...(isActive !== undefined ? { isActive } : {}),
  }

  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      select: userSelect,
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      skip:  (page - 1) * limit,
      take:  limit,
    }),
  ])

  return {
    data: users.map(formatUser),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}

// ── getUserById ───────────────────────────────────────────────────────────────

export async function getUserById(id: string) {
  const user = await db.user.findUnique({
    where:  { id },
    select: userSelect,
  })
  if (!user) return null
  return formatUser(user)
}

// ── createUser ────────────────────────────────────────────────────────────────

export async function createUser(
  body:    CreateUserBody,
  actorId: string,
): Promise<{ user: ReturnType<typeof formatUser>; tempPassword: string }> {
  // Check email uniqueness
  const existing = await db.user.findUnique({ where: { email: body.email } })
  if (existing) {
    const err = new Error('A user with this email already exists') as Error & { statusCode: number }
    err.statusCode = 409
    throw err
  }

  // Check employeeId uniqueness (if provided)
  if (body.employeeId) {
    const existingEmp = await db.user.findUnique({ where: { employeeId: body.employeeId } })
    if (existingEmp) {
      const err = new Error('A user with this employee ID already exists') as Error & { statusCode: number }
      err.statusCode = 409
      throw err
    }
  }

  // Validate district exists if provided
  if (body.districtId) {
    const district = await db.district.findUnique({ where: { id: body.districtId } })
    if (!district) {
      const err = new Error('District not found') as Error & { statusCode: number }
      err.statusCode = 404
      throw err
    }
  }

  // Generate a temp password: 12-char random hex
  const tempPassword = generateRawToken().slice(0, 12)
  const passwordHash = await hashPassword(tempPassword)

  const user = await db.user.create({
    data: {
      fullName:   body.fullName,
      email:      body.email,
      role:       body.role,
      districtId: body.districtId ?? null,
      employeeId: body.employeeId ?? null,
      passwordHash,
      createdBy:  actorId,
    },
    select: userSelect,
  })

  return { user: formatUser(user), tempPassword }
}

// ── updateUser ────────────────────────────────────────────────────────────────

export async function updateUser(
  id:      string,
  body:    UpdateUserBody,
  actorId: string,
) {
  const existing = await db.user.findUnique({ where: { id }, select: userSelect })
  if (!existing) {
    const err = new Error('User not found') as Error & { statusCode: number }
    err.statusCode = 404
    throw err
  }

  // Email uniqueness check (if changing email)
  if (body.email && body.email !== existing.email) {
    const conflict = await db.user.findUnique({ where: { email: body.email } })
    if (conflict) {
      const err = new Error('A user with this email already exists') as Error & { statusCode: number }
      err.statusCode = 409
      throw err
    }
  }

  // EmployeeId uniqueness (if changing)
  if (body.employeeId !== undefined && body.employeeId !== null && body.employeeId !== existing.employeeId) {
    const conflict = await db.user.findUnique({ where: { employeeId: body.employeeId } })
    if (conflict) {
      const err = new Error('A user with this employee ID already exists') as Error & { statusCode: number }
      err.statusCode = 409
      throw err
    }
  }

  // Validate district
  if (body.districtId) {
    const district = await db.district.findUnique({ where: { id: body.districtId } })
    if (!district) {
      const err = new Error('District not found') as Error & { statusCode: number }
      err.statusCode = 404
      throw err
    }
  }

  const updated = await db.user.update({
    where:  { id },
    data:   {
      ...(body.fullName   !== undefined ? { fullName:   body.fullName }   : {}),
      ...(body.email      !== undefined ? { email:      body.email }      : {}),
      ...(body.role       !== undefined ? { role:       body.role }       : {}),
      ...(body.districtId !== undefined ? { districtId: body.districtId } : {}),
      ...(body.employeeId !== undefined ? { employeeId: body.employeeId } : {}),
    },
    select: userSelect,
  })

  return {
    user:    formatUser(updated),
    oldUser: formatUser(existing),
  }
}

// ── deactivateUser ────────────────────────────────────────────────────────────

export async function deactivateUser(id: string, actorId: string) {
  if (id === actorId) {
    const err = new Error('You cannot deactivate your own account') as Error & { statusCode: number }
    err.statusCode = 400
    throw err
  }

  const user = await db.user.findUnique({ where: { id }, select: { id: true, isActive: true, fullName: true, email: true } })
  if (!user) {
    const err = new Error('User not found') as Error & { statusCode: number }
    err.statusCode = 404
    throw err
  }
  if (!user.isActive) {
    const err = new Error('User is already inactive') as Error & { statusCode: number }
    err.statusCode = 400
    throw err
  }

  await db.user.update({ where: { id }, data: { isActive: false } })
  return user
}

// ── activateUser ──────────────────────────────────────────────────────────────

export async function activateUser(id: string, actorId: string) {
  const user = await db.user.findUnique({ where: { id }, select: { id: true, isActive: true, fullName: true, email: true } })
  if (!user) {
    const err = new Error('User not found') as Error & { statusCode: number }
    err.statusCode = 404
    throw err
  }
  if (user.isActive) {
    const err = new Error('User is already active') as Error & { statusCode: number }
    err.statusCode = 400
    throw err
  }

  await db.user.update({ where: { id }, data: { isActive: true } })
  return user
}

// ── resetPassword ─────────────────────────────────────────────────────────────

export async function resetPassword(id: string, actorId: string) {
  const user = await db.user.findUnique({
    where:  { id },
    select: { id: true, fullName: true, email: true, isActive: true },
  })
  if (!user) {
    const err = new Error('User not found') as Error & { statusCode: number }
    err.statusCode = 404
    throw err
  }
  if (!user.isActive) {
    const err = new Error('Cannot reset password for an inactive user') as Error & { statusCode: number }
    err.statusCode = 400
    throw err
  }

  const tempPassword = generateRawToken().slice(0, 12)
  const passwordHash = await hashPassword(tempPassword)

  await db.user.update({
    where: { id },
    data:  {
      passwordHash,
      mustChangePassword: true,
      passwordChangedAt:  new Date(),
    },
  })

  return { user, tempPassword }
}

// ── Format helper ─────────────────────────────────────────────────────────────

function formatUser(user: {
  id:          string
  employeeId:  string | null
  fullName:    string
  fullNameAr:  string | null
  email:       string
  role:        string
  districtId:  string | null
  isActive:    boolean
  lastLoginAt: Date | null
  createdAt:   Date
  district:    { id: string; name: string; code: string } | null
}) {
  return {
    id:         user.id,
    employeeId: user.employeeId,
    fullName:   user.fullName,
    fullNameAr: user.fullNameAr ?? null,
    email:      user.email,
    role:       user.role,
    districtId: user.districtId,
    district:   user.district,
    isActive:   user.isActive,
    lastLogin:  user.lastLoginAt?.toISOString() ?? null,
    createdAt:  user.createdAt.toISOString(),
  }
}
