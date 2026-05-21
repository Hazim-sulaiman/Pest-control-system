// =============================================================================
// Authentication Middleware — apps/api/src/middleware/authenticate.ts
//
// Verifies the Bearer JWT on every protected request and attaches the decoded
// payload to req.user. All downstream handlers and middleware (authorize,
// auditLogger) read from req.user — they never touch the token again.
//
// Token errors are distinguished:
//   TokenExpiredError  → 401 TOKEN_EXPIRED   (client should silently refresh)
//   JsonWebTokenError  → 401 INVALID_TOKEN   (malformed / wrong signature)
//   anything else      → 401 INVALID_TOKEN   (safe fallback)
// =============================================================================

import { FastifyRequest, FastifyReply } from 'fastify'
import jwt, { TokenExpiredError } from 'jsonwebtoken'
import type { UserRole } from '@prisma/client'

// ── JWT payload contract ─────────────────────────────────────────────────────
// This must stay in sync with the payload shape built in auth.service.ts.
// All fields are required — the auth service always includes all of them.
export interface JwtPayload {
  sub:         string      // user UUID (primary key in users table)
  email:       string      // used by auditLogger for the actor snapshot
  fullName:    string      // used by auditLogger for the actor snapshot
  role:        UserRole    // typed against the Prisma enum
  permissions: string[]   // permission strings from ROLE_PERMISSIONS map
  jti:         string      // unique token ID — reserved for revocation list (V1)
  iat:         number      // issued-at (seconds)
  exp:         number      // expiry (seconds)
}

// ── Extend FastifyRequest ─────────────────────────────────────────────────────
// This declaration runs once when the module is first imported and makes
// `req.user` available with the correct type on every request handler.
declare module 'fastify' {
  interface FastifyRequest {
    user: JwtPayload
  }
}

// ── Middleware ────────────────────────────────────────────────────────────────
export async function authenticate(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const authHeader = req.headers.authorization

  if (!authHeader?.startsWith('Bearer ')) {
    reply.code(401).send({
      success: false,
      error: { code: 'MISSING_TOKEN', message: 'Authentication required' },
    })
    return
  }

  const token = authHeader.slice(7)  // strip "Bearer " prefix

  try {
    // JWT_SECRET is guaranteed non-null by the startup guard in server.ts
    req.user = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload
  } catch (err) {
    const isExpired = err instanceof TokenExpiredError

    reply.code(401).send({
      success: false,
      error: {
        code:    isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
        message: isExpired ? 'Session expired — please refresh your token' : 'Invalid token',
      },
    })
  }
}
