// =============================================================================
// User Management Routes — apps/api/src/modules/users/users.routes.ts
// =============================================================================

import { FastifyInstance } from 'fastify'
import { authenticate }   from '../../middleware/authenticate'
import { authorize }      from '../../middleware/authorize'
import { writeAuditLog }  from '../../middleware/auditLogger'
import {
  listUsersQuerySchema,
  createUserBodySchema,
  updateUserBodySchema,
  userIdParamsSchema,
  changeStatusBodySchema,
} from './users.schema'
import {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deactivateUser,
  activateUser,
  resetPassword,
} from './users.service'

// ── Error helper ──────────────────────────────────────────────────────────────

function handleError(err: unknown, reply: any) {
  const e = err as Error & { statusCode?: number }
  const code    = e.statusCode ?? 500
  const message = e.message   ?? 'Internal server error'
  return reply.code(code).send({ success: false, error: { message } })
}

// ── Routes ────────────────────────────────────────────────────────────────────

export async function usersRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── GET /api/users ─────────────────────────────────────────────────────────

  app.get('/', { preHandler: authorize('users:manage') }, async (req, reply) => {
    const parsed = listUsersQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return reply.code(400).send({
        success: false,
        error: { message: 'Invalid query parameters', details: parsed.error.flatten().fieldErrors },
      })
    }
    try {
      const result = await listUsers(parsed.data)
      return reply.send({ success: true, ...result })
    } catch (err) {
      return handleError(err, reply)
    }
  })

  // ── GET /api/users/:id ─────────────────────────────────────────────────────

  app.get('/:id', { preHandler: authorize('users:manage') }, async (req, reply) => {
    const parsed = userIdParamsSchema.safeParse(req.params)
    if (!parsed.success) {
      return reply.code(400).send({ success: false, error: { message: 'Invalid user ID' } })
    }
    try {
      const user = await getUserById(parsed.data.id)
      if (!user) return reply.code(404).send({ success: false, error: { message: 'User not found' } })
      return reply.send({ success: true, data: user })
    } catch (err) {
      return handleError(err, reply)
    }
  })

  // ── POST /api/users ────────────────────────────────────────────────────────

  app.post('/', { preHandler: authorize('users:manage') }, async (req, reply) => {
    const parsed = createUserBodySchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({
        success: false,
        error: { message: 'Validation failed', details: parsed.error.flatten().fieldErrors },
      })
    }
    try {
      const { user, tempPassword } = await createUser(parsed.data, req.user.sub)
      void writeAuditLog({
        req,
        entityType:  'user',
        entityId:    user.id,
        entityLabel: user.email,
        action:      'created',
        newValues:   { role: user.role, email: user.email, fullName: user.fullName },
      })
      return reply.code(201).send({ success: true, data: { user, tempPassword } })
    } catch (err) {
      return handleError(err, reply)
    }
  })

  // ── PUT /api/users/:id ─────────────────────────────────────────────────────

  app.put('/:id', { preHandler: authorize('users:manage') }, async (req, reply) => {
    const paramsParsed = userIdParamsSchema.safeParse(req.params)
    if (!paramsParsed.success) {
      return reply.code(400).send({ success: false, error: { message: 'Invalid user ID' } })
    }
    const bodyParsed = updateUserBodySchema.safeParse(req.body)
    if (!bodyParsed.success) {
      return reply.code(400).send({
        success: false,
        error: { message: 'Validation failed', details: bodyParsed.error.flatten().fieldErrors },
      })
    }
    try {
      const { user, oldUser } = await updateUser(paramsParsed.data.id, bodyParsed.data, req.user.sub)
      void writeAuditLog({
        req,
        entityType:  'user',
        entityId:    user.id,
        entityLabel: user.email,
        action:      'updated',
        oldValues:   { role: oldUser.role, email: oldUser.email, fullName: oldUser.fullName, districtId: oldUser.districtId },
        newValues:   { role: user.role,    email: user.email,    fullName: user.fullName,    districtId: user.districtId },
      })
      return reply.send({ success: true, data: user })
    } catch (err) {
      return handleError(err, reply)
    }
  })

  // ── POST /api/users/:id/deactivate ─────────────────────────────────────────

  app.post('/:id/deactivate', { preHandler: authorize('users:manage') }, async (req, reply) => {
    const parsed = userIdParamsSchema.safeParse(req.params)
    if (!parsed.success) {
      return reply.code(400).send({ success: false, error: { message: 'Invalid user ID' } })
    }
    try {
      const user = await deactivateUser(parsed.data.id, req.user.sub)
      void writeAuditLog({
        req,
        entityType:  'user',
        entityId:    user.id,
        entityLabel: user.email,
        action:      'deactivated',
        oldValues:   { isActive: true },
        newValues:   { isActive: false },
      })
      return reply.send({ success: true, data: { id: user.id, isActive: false } })
    } catch (err) {
      return handleError(err, reply)
    }
  })

  // ── POST /api/users/:id/reset-password ────────────────────────────────────

  app.post('/:id/reset-password', { preHandler: authorize('users:manage') }, async (req, reply) => {
    const parsed = userIdParamsSchema.safeParse(req.params)
    if (!parsed.success) {
      return reply.code(400).send({ success: false, error: { message: 'Invalid user ID' } })
    }
    try {
      const { user, tempPassword } = await resetPassword(parsed.data.id, req.user.sub)
      void writeAuditLog({
        req,
        entityType:  'user',
        entityId:    user.id,
        entityLabel: user.email,
        action:      'password_reset',
        newValues:   { mustChangePassword: true, resetBy: req.user.sub },
      })
      return reply.send({ success: true, data: { tempPassword } })
    } catch (err) {
      return handleError(err, reply)
    }
  })

  // ── POST /api/users/:id/activate ───────────────────────────────────────────

  app.post('/:id/activate', { preHandler: authorize('users:manage') }, async (req, reply) => {
    const parsed = userIdParamsSchema.safeParse(req.params)
    if (!parsed.success) {
      return reply.code(400).send({ success: false, error: { message: 'Invalid user ID' } })
    }
    try {
      const user = await activateUser(parsed.data.id, req.user.sub)
      void writeAuditLog({
        req,
        entityType:  'user',
        entityId:    user.id,
        entityLabel: user.email,
        action:      'activated',
        oldValues:   { isActive: false },
        newValues:   { isActive: true },
      })
      return reply.send({ success: true, data: { id: user.id, isActive: true } })
    } catch (err) {
      return handleError(err, reply)
    }
  })
}
