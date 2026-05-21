// =============================================================================
// Auth Service — apps/api/src/modules/auth/auth.service.ts
//
// All authentication business logic lives here. Route handlers call this
// service and handle HTTP concerns (cookies, response codes) themselves.
//
// FLOWS IMPLEMENTED:
//
//  login()    → verify credentials → issue access + refresh token pair
//  refresh()  → rotate refresh token → issue new access + refresh token pair
//  logout()   → revoke refresh token from DB → clear cookie
//  getMe()    → return current user's profile
//
// REFRESH TOKEN ROTATION:
//   Every call to refresh() revokes the old token and creates a brand new one
//   (same familyId — different tokenHash). This ensures a token can only be
//   used once. If a refresh token is presented after it has already been
//   revoked, it means someone replayed a stolen token → the ENTIRE family is
//   revoked, forcing re-authentication on all devices.
//
// ACCOUNT LOCKING:
//   5 consecutive failed logins → account locked for 30 minutes.
//   Successful login resets the counter.
// =============================================================================

import crypto                                from 'node:crypto'
import { db }                               from '../../lib/prisma'
import { verifyPassword, hashPassword,
         generateRawToken, hashToken }       from '../../lib/hash'
import { signAccessToken, REFRESH_TTL_MS }  from '../../lib/jwt'
import type { SignTokenInput }              from '../../lib/jwt'
import type { UserRole }                    from '@prisma/client'

// ── Constants ─────────────────────────────────────────────────────────────────

const MAX_FAILED_ATTEMPTS   = 5
const LOCKOUT_DURATION_MS   = 30 * 60 * 1000   // 30 minutes

// ── Custom error class ────────────────────────────────────────────────────────
// AuthError carries an HTTP status code and a machine-readable code string.
// Route handlers check instanceof AuthError and forward its fields to the
// response — no need to re-map errors at every call site.

export class AuthError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code:       string,
    message:                    string,
    public readonly extra?:     Record<string, unknown>,
  ) {
    super(message)
    this.name = 'AuthError'
  }
}

// ── Return types ──────────────────────────────────────────────────────────────

export interface AuthUser {
  id:                 string
  fullName:           string
  email:              string
  role:               UserRole
  permissions:        string[]
  districtId:         string | null
  lastLoginAt:        Date | null
  mustChangePassword: boolean
}

export interface LoginResult {
  accessToken:  string
  refreshToken: string   // raw token — caller sets this in an httpOnly cookie
  user:         AuthUser
}

export interface RefreshResult {
  accessToken:        string
  refreshToken:       string   // new raw token — caller replaces the existing cookie
  mustChangePassword: boolean  // if true, client must redirect to /change-password
}

// ── Internal helpers ──────────────────────────────────────────────────────────

/** Convert a DB user row into the public-facing AuthUser shape */
function toAuthUser(
  user:        { id: string; fullName: string; email: string; role: UserRole;
                 districtId: string | null; lastLoginAt: Date | null;
                 mustChangePassword: boolean },
  permissions: string[],
): AuthUser {
  return {
    id:                 user.id,
    fullName:           user.fullName,
    email:              user.email,
    role:               user.role,
    permissions,
    districtId:         user.districtId,
    lastLoginAt:        user.lastLoginAt,
    mustChangePassword: user.mustChangePassword,
  }
}

/**
 * Create a new refresh token row in the DB and return the raw token.
 *
 * @param userId    - The user this token belongs to
 * @param familyId  - Token rotation family (crypto.randomUUID() for first
 *                    issuance; same familyId on rotation)
 * @param ip        - Client IP (stored for audit purposes)
 * @param userAgent - Browser / client identifier
 */
async function createRefreshToken(
  userId:    string,
  familyId:  string,
  ip?:       string,
  userAgent?:string,
): Promise<string> {
  const raw       = generateRawToken()
  const tokenHash = hashToken(raw)
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS)

  await db.refreshToken.create({
    data: {
      userId,
      tokenHash,
      familyId,
      expiresAt,
      ipAddress: ip        ?? null,
      userAgent: userAgent ?? null,
    },
  })

  return raw   // return raw — caller puts this in the httpOnly cookie
}


// =============================================================================
// login()
// =============================================================================

export interface LoginInput {
  email:     string
  password:  string
  ip?:       string
  userAgent?:string
}

export async function login(input: LoginInput): Promise<LoginResult> {
  const { email, password, ip, userAgent } = input

  // ── 1. Find user by email ──────────────────────────────────────────────────
  // Select only what we need — never return passwordHash to callers.
  const user = await db.user.findUnique({
    where:  { email },
    select: {
      id:                  true,
      fullName:            true,
      email:               true,
      role:                true,
      passwordHash:        true,
      isActive:            true,
      districtId:          true,
      failedLoginAttempts: true,
      lockedUntil:         true,
      lastLoginAt:         true,
      mustChangePassword:  true,
    },
  })

  // ── 2. Verify password (timing-safe even when user not found) ──────────────
  // verifyPassword() always runs bcrypt — prevents timing-based email enumeration.
  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? null)

  // ── 3. Account state checks — after password verify to prevent timing leaks ─

  if (!user || !passwordMatches) {
    // Increment failed attempts only if the user actually exists
    if (user) {
      const newAttempts = user.failedLoginAttempts + 1
      const shouldLock  = newAttempts >= MAX_FAILED_ATTEMPTS

      await db.user.update({
        where: { id: user.id },
        data:  {
          failedLoginAttempts: newAttempts,
          lockedUntil: shouldLock
            ? new Date(Date.now() + LOCKOUT_DURATION_MS)
            : undefined,
        },
      })

      if (shouldLock) {
        throw new AuthError(429, 'ACCOUNT_LOCKED',
          'Too many failed login attempts. Account is locked for 30 minutes.',
          { retryAfterMinutes: 30 },
        )
      }
    }

    // Same error message whether email exists or not — do not reveal which
    throw new AuthError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
  }

  // ── 4. Check account is active ─────────────────────────────────────────────
  if (!user.isActive) {
    throw new AuthError(403, 'ACCOUNT_INACTIVE',
      'Your account has been deactivated. Contact your system administrator.',
    )
  }

  // ── 5. Check account is not locked ────────────────────────────────────────
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const secondsRemaining = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000)
    throw new AuthError(429, 'ACCOUNT_LOCKED',
      'Account is temporarily locked due to too many failed login attempts.',
      { retryAfterSeconds: secondsRemaining },
    )
  }

  // ── 6. Reset failed attempts and update last login ─────────────────────────
  await db.user.update({
    where: { id: user.id },
    data:  {
      failedLoginAttempts: 0,
      lockedUntil:         null,
      lastLoginAt:         new Date(),
    },
  })

  // ── 7. Issue tokens ────────────────────────────────────────────────────────
  const tokenInput: SignTokenInput = {
    sub:      user.id,
    email:    user.email,
    fullName: user.fullName,
    role:     user.role,
  }

  const accessToken  = signAccessToken(tokenInput)
  const familyId     = crypto.randomUUID()
  const refreshToken = await createRefreshToken(user.id, familyId, ip, userAgent)

  // ── 8. Build permissions for the response ──────────────────────────────────
  // Import inline to avoid circular dependency — permissions live in shared-types
  const { ROLE_PERMISSIONS } = await import('shared-types')
  const permissions = ROLE_PERMISSIONS[user.role] as string[]

  return {
    accessToken,
    refreshToken,
    user: toAuthUser(user, permissions),
  }
}


// =============================================================================
// refresh()
// =============================================================================

export interface RefreshInput {
  rawToken:  string
  ip?:       string
  userAgent?:string
}

export async function refresh(input: RefreshInput): Promise<RefreshResult> {
  const { rawToken, ip, userAgent } = input
  const tokenHash = hashToken(rawToken)

  // ── 1. Look up the token by its hash ───────────────────────────────────────
  const token = await db.refreshToken.findUnique({
    where:   { tokenHash },
    include: {
      user: {
        select: {
          id:                 true,
          fullName:           true,
          email:              true,
          role:               true,
          isActive:           true,
          districtId:         true,
          lastLoginAt:        true,
          mustChangePassword: true,
        },
      },
    },
  })

  if (!token) {
    throw new AuthError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token not found')
  }

  // ── 2. Token reuse detection ───────────────────────────────────────────────
  // If this token has already been revoked, it means either:
  //   a) The client sent an old token (bug), or
  //   b) An attacker stole a used token and is replaying it.
  // Either way, revoke the entire family to force re-authentication.
  if (token.revokedAt !== null) {
    await db.refreshToken.updateMany({
      where: { familyId: token.familyId },
      data:  { revokedAt: new Date(), revokeReason: 'replay_detected' },
    })
    throw new AuthError(401, 'TOKEN_REUSE_DETECTED',
      'Security violation: refresh token reuse detected. Please log in again.',
    )
  }

  // ── 3. Expiry check ────────────────────────────────────────────────────────
  if (token.expiresAt < new Date()) {
    throw new AuthError(401, 'REFRESH_TOKEN_EXPIRED',
      'Session expired. Please log in again.',
    )
  }

  // ── 4. User state check ───────────────────────────────────────────────────
  if (!token.user.isActive) {
    throw new AuthError(403, 'ACCOUNT_INACTIVE',
      'Your account has been deactivated. Contact your system administrator.',
    )
  }

  // ── 5. Rotate: revoke old token, issue new one with the same familyId ──────
  await db.refreshToken.update({
    where: { id: token.id },
    data:  { revokedAt: new Date(), revokeReason: 'rotated' },
  })

  const newRawToken = await createRefreshToken(
    token.userId,
    token.familyId,   // ← same family; a chain of rotation
    ip,
    userAgent,
  )

  // ── 6. Issue new access token ──────────────────────────────────────────────
  const newAccessToken = signAccessToken({
    sub:      token.user.id,
    email:    token.user.email,
    fullName: token.user.fullName,
    role:     token.user.role,
  })

  return {
    accessToken:        newAccessToken,
    refreshToken:       newRawToken,
    mustChangePassword: token.user.mustChangePassword,
  }
}


// =============================================================================
// logout()
// =============================================================================

export async function logout(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken)

  const token = await db.refreshToken.findUnique({
    where:  { tokenHash },
    select: { id: true, revokedAt: true },
  })

  // Already revoked or not found — treat as success (idempotent logout)
  if (!token || token.revokedAt !== null) return

  await db.refreshToken.update({
    where: { id: token.id },
    data:  { revokedAt: new Date(), revokeReason: 'logout' },
  })
}


// =============================================================================
// getMe()
// =============================================================================

export async function getMe(userId: string): Promise<AuthUser> {
  const user = await db.user.findUnique({
    where:  { id: userId },
    select: {
      id:                 true,
      fullName:           true,
      email:              true,
      role:               true,
      isActive:           true,
      districtId:         true,
      lastLoginAt:        true,
      mustChangePassword: true,
    },
  })

  if (!user) {
    throw new AuthError(401, 'USER_NOT_FOUND',
      'User no longer exists. Please log in again.',
    )
  }

  if (!user.isActive) {
    throw new AuthError(403, 'ACCOUNT_INACTIVE',
      'Your account has been deactivated.',
    )
  }

  const { ROLE_PERMISSIONS } = await import('shared-types')
  const permissions = ROLE_PERMISSIONS[user.role] as string[]

  return toAuthUser(user, permissions)
}


// =============================================================================
// changePassword()
// =============================================================================
// Called by an authenticated user to change their own password.
// Validates the current password before accepting the new one.
// Clears must_change_password on success.
// =============================================================================

export interface ChangePasswordInput {
  userId:          string
  currentPassword: string
  newPassword:     string
}

export async function changePassword(input: ChangePasswordInput): Promise<void> {
  const { userId, currentPassword, newPassword } = input

  const user = await db.user.findUnique({
    where:  { id: userId },
    select: { id: true, passwordHash: true, isActive: true },
  })

  if (!user) {
    throw new AuthError(401, 'USER_NOT_FOUND', 'User not found')
  }
  if (!user.isActive) {
    throw new AuthError(403, 'ACCOUNT_INACTIVE', 'Account is inactive')
  }

  const matches = await verifyPassword(currentPassword, user.passwordHash)
  if (!matches) {
    throw new AuthError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect')
  }

  // Reject if new password is identical to the current one
  const isSamePassword = await verifyPassword(newPassword, user.passwordHash)
  if (isSamePassword) {
    throw new AuthError(400, 'SAME_PASSWORD',
      'New password must be different from your current password',
    )
  }

  const newHash = await hashPassword(newPassword)

  // Update password and clear the force-change flag
  await db.user.update({
    where: { id: userId },
    data:  {
      passwordHash:       newHash,
      mustChangePassword: false,
      passwordChangedAt:  new Date(),
    },
  })

  // Revoke all existing refresh tokens — any stolen session cookie is now dead
  await db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data:  { revokedAt: new Date(), revokeReason: 'password_changed' },
  })
}


