// =============================================================================
// Auth Routes — apps/api/src/modules/auth/auth.routes.ts
//
// HTTP layer for authentication. Each handler:
//   1. Validates the request (Zod for body, cookie check for token routes)
//   2. Calls the auth service (all business logic lives there)
//   3. Manages the httpOnly refresh-token cookie
//   4. Returns a structured JSON response
//
// ERROR HANDLING:
//   AuthError   → forward code + httpStatus directly to the response
//   Any other   → log as internal error, return 500 INTERNAL_ERROR
//
// COOKIE DESIGN:
//   Name:     phc_refresh
//   Path:     /api/auth   → cookie is ONLY sent to auth endpoints, not every API call
//   HttpOnly: true        → JavaScript cannot read it (XSS protection)
//   Secure:   true in production (HTTPS only)
//   SameSite: strict      → not sent on cross-origin requests (CSRF protection)
//   MaxAge:   7 days      → browser clears it automatically after expiry
// =============================================================================

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { authenticate }                     from '../../middleware/authenticate'
import { writeAuditLog }                    from '../../middleware/auditLogger'
import { loginBodySchema,
         changePasswordBodySchema }         from './auth.schema'
import * as AuthService                     from './auth.service'
import { AuthError }                        from './auth.service'

// ── Cookie config ─────────────────────────────────────────────────────────────

const REFRESH_COOKIE = 'phc_refresh'

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure:   process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path:     '/api/auth',                  // cookie only sent on /api/auth/* requests
  maxAge:   7 * 24 * 60 * 60,            // seconds — matches REFRESH_TTL_SECONDS
} as const

// ── Shared error helpers ──────────────────────────────────────────────────────

function sendValidationError(reply: FastifyReply, details: unknown) {
  return reply.code(400).send({
    success: false,
    error: {
      code:    'VALIDATION_ERROR',
      message: 'Invalid request body',
      details,
    },
  })
}

function handleError(req: FastifyRequest, reply: FastifyReply, err: unknown) {
  if (err instanceof AuthError) {
    return reply.code(err.httpStatus).send({
      success: false,
      error: {
        code:    err.code,
        message: err.message,
        ...(err.extra ? { details: err.extra } : {}),
      },
    })
  }
  req.log.error(err, '[auth] unexpected error')
  return reply.code(500).send({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  })
}

// ── Route registration ────────────────────────────────────────────────────────

export async function authRoutes(app: FastifyInstance) {

  // ===========================================================================
  // POST /api/auth/login
  // ===========================================================================
  // No authentication required — this IS the authentication endpoint.
  // Rate limiting is handled globally (100/min) — see server.ts.
  // A stricter per-IP limit should be added in V1 via a Redis counter.
  // ===========================================================================
  app.post('/login', async (req: FastifyRequest, reply: FastifyReply) => {
    // ── Validate body ──────────────────────────────────────────────────────
    const parsed = loginBodySchema.safeParse(req.body)
    if (!parsed.success) {
      return sendValidationError(reply, parsed.error.flatten().fieldErrors)
    }

    try {
      const result = await AuthService.login({
        email:     parsed.data.email,
        password:  parsed.data.password,
        ip:        req.ip,
        userAgent: req.headers['user-agent'],
      })

      // ── Set the refresh token cookie ─────────────────────────────────────
      reply.setCookie(REFRESH_COOKIE, result.refreshToken, COOKIE_OPTIONS)

      return reply.code(200).send({
        success: true,
        data: {
          accessToken: result.accessToken,
          user:        result.user,
        },
      })
    } catch (err) {
      return handleError(req, reply, err)
    }
  })


  // ===========================================================================
  // POST /api/auth/refresh
  // ===========================================================================
  // Silently exchanges an existing refresh token cookie for a new access token
  // and a rotated refresh token cookie. Called automatically by the frontend
  // Axios interceptor when a 401 TOKEN_EXPIRED response is received.
  // ===========================================================================
  app.post('/refresh', async (req: FastifyRequest, reply: FastifyReply) => {
    // ── Read refresh token from httpOnly cookie ────────────────────────────
    const rawToken = req.cookies[REFRESH_COOKIE]
    if (!rawToken) {
      return reply.code(401).send({
        success: false,
        error: { code: 'MISSING_REFRESH_TOKEN', message: 'No refresh token found' },
      })
    }

    try {
      const result = await AuthService.refresh({
        rawToken,
        ip:        req.ip,
        userAgent: req.headers['user-agent'],
      })

      // ── Replace the cookie with the rotated token ─────────────────────────
      reply.setCookie(REFRESH_COOKIE, result.refreshToken, COOKIE_OPTIONS)

      return reply.code(200).send({
        success: true,
        data: {
          accessToken:        result.accessToken,
          mustChangePassword: result.mustChangePassword,
        },
      })
    } catch (err) {
      // On any refresh failure, clear the cookie so the client is forced
      // to the login page rather than retrying indefinitely.
      if (err instanceof AuthError) {
        reply.clearCookie(REFRESH_COOKIE, { path: '/api/auth' })
      }
      return handleError(req, reply, err)
    }
  })


  // ===========================================================================
  // DELETE /api/auth/logout
  // ===========================================================================
  // Revokes the refresh token from the DB and clears the cookie.
  // Always succeeds from the client's perspective — even if the cookie is
  // missing or already revoked. (Idempotent)
  // ===========================================================================
  app.delete('/logout', async (req: FastifyRequest, reply: FastifyReply) => {
    const rawToken = req.cookies[REFRESH_COOKIE]

    if (rawToken) {
      // Best-effort revocation — do not fail the response if this errors
      await AuthService.logout(rawToken).catch((err) => {
        req.log.warn(err, '[auth] logout revocation failed')
      })
    }

    // Always clear the cookie regardless of whether a token was found
    reply.clearCookie(REFRESH_COOKIE, { path: '/api/auth' })

    return reply.code(200).send({ success: true })
  })


  // ===========================================================================
  // GET /api/auth/me
  // ===========================================================================
  // Returns the current user's profile.
  // Requires a valid access token (authenticate preHandler).
  // The frontend calls this on app load to restore session after a page refresh.
  // ===========================================================================
  // ===========================================================================
  // POST /api/auth/change-password
  // ===========================================================================
  // Authenticated users change their own password. Validates the current
  // password before accepting the new one. Clears must_change_password flag.
  // ===========================================================================
  app.post(
    '/change-password',
    { preHandler: authenticate },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const parsed = changePasswordBodySchema.safeParse(req.body)
      if (!parsed.success) {
        return sendValidationError(reply, parsed.error.flatten().fieldErrors)
      }
      try {
        await AuthService.changePassword({
          userId:          req.user.sub,
          currentPassword: parsed.data.currentPassword,
          newPassword:     parsed.data.newPassword,
        })
        void writeAuditLog({
          req,
          entityType:  'user',
          entityId:    req.user.sub,
          entityLabel: req.user.email,
          action:      'password_changed',
          newValues:   { mustChangePassword: false, allTokensRevoked: true },
        })
        return reply.code(200).send({ success: true })
      } catch (err) {
        return handleError(req, reply, err)
      }
    },
  )


  // ===========================================================================
  // GET /api/auth/me
  // ===========================================================================
  app.get(
    '/me',
    { preHandler: authenticate },
    async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        const user = await AuthService.getMe(req.user.sub)

        return reply.code(200).send({
          success: true,
          data:    user,
        })
      } catch (err) {
        return handleError(req, reply, err)
      }
    },
  )
}
