// =============================================================================
// JWT Utilities — apps/api/src/lib/jwt.ts
//
// Responsible for signing access tokens only.
// Verification lives in middleware/authenticate.ts (runs on every request).
//
// ACCESS TOKEN DESIGN:
//   - Lifetime: 15 minutes
//   - Algorithm: HS256 (HMAC-SHA256 with shared secret)
//   - Storage: JavaScript memory only (never localStorage, never sessionStorage)
//   - Transport: Authorization: Bearer <token> header
//
// REFRESH TOKEN DESIGN (not a JWT — lives in hash.ts + DB):
//   - Refresh tokens are opaque random strings, not JWTs.
//   - They live in the DB and are rotated on every use.
//   - See auth.service.ts for the full refresh flow.
// =============================================================================

import jwt          from 'jsonwebtoken'
import crypto       from 'node:crypto'
import type { UserRole } from '@prisma/client'
import { ROLE_PERMISSIONS } from 'shared-types'

// ── Token lifetime ────────────────────────────────────────────────────────────

const ACCESS_TTL_SECONDS = 15 * 60   // 15 minutes

// ── Payload shape ─────────────────────────────────────────────────────────────
// This must stay in sync with JwtPayload in middleware/authenticate.ts.
// All fields are required — every token issued by signAccessToken includes all.

export interface AccessTokenPayload {
  sub:         string      // user UUID — primary key in users table
  email:       string      // actor email — used by audit logger
  fullName:    string      // actor name  — used by audit logger
  role:        UserRole    // from Prisma UserRole enum
  permissions: string[]   // from ROLE_PERMISSIONS[role]
  jti:         string      // unique token ID — reserved for future revocation list
  iat:         number      // issued-at  (set by jsonwebtoken automatically)
  exp:         number      // expiry     (set by jsonwebtoken automatically)
}

// ── Input type (what callers provide — jti/iat/exp are auto-generated) ────────

export type SignTokenInput = Pick<
  AccessTokenPayload,
  'sub' | 'email' | 'fullName' | 'role'
>

// ── Token signing ─────────────────────────────────────────────────────────────

/**
 * Sign a new 15-minute access token.
 *
 * Permissions are derived from the user's role using the ROLE_PERMISSIONS
 * map from shared-types. This means permission changes take effect on the
 * next login (or next token refresh), not immediately — acceptable for MVP.
 *
 * JWT_SECRET is guaranteed non-null by the startup guard in server.ts.
 */
export function signAccessToken(input: SignTokenInput): string {
  const permissions = ROLE_PERMISSIONS[input.role] as string[]

  const payload: Omit<AccessTokenPayload, 'iat' | 'exp'> = {
    sub:         input.sub,
    email:       input.email,
    fullName:    input.fullName,
    role:        input.role,
    permissions,
    jti:         crypto.randomUUID(),
  }

  return jwt.sign(payload, process.env.JWT_SECRET!, {
    expiresIn: ACCESS_TTL_SECONDS,
    algorithm: 'HS256',
  })
}

// ── Constants ─────────────────────────────────────────────────────────────────

export const REFRESH_TTL_SECONDS  = 7 * 24 * 60 * 60   // 7 days
export const REFRESH_TTL_MS       = REFRESH_TTL_SECONDS * 1000
