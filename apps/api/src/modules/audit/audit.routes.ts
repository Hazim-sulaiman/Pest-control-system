// =============================================================================
// Audit Routes — apps/api/src/modules/audit/audit.routes.ts
//
// GET /api/audit   — paginated, filtered, sorted audit log
// Requires: authenticate + audit:read permission
// =============================================================================

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { authenticate }       from '../../middleware/authenticate'
import { authorize }          from '../../middleware/authorize'
import { listAuditQuerySchema } from './audit.schema'
import { db }                 from '../../lib/prisma'
import type { Prisma }        from '@prisma/client'

export async function auditRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ===========================================================================
  // GET /api/audit
  // ===========================================================================
  app.get(
    '/',
    { preHandler: authorize('audit:read') },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const parsed = listAuditQuerySchema.safeParse(req.query)
      if (!parsed.success) {
        return reply.code(400).send({
          success: false,
          error: {
            code:    'VALIDATION_ERROR',
            message: 'Invalid query parameters',
            details: parsed.error.flatten().fieldErrors,
          },
        })
      }

      const { page, limit, actorId, entityType, action, start, end } = parsed.data
      const skip = (page - 1) * limit

      // ── Build WHERE clause ─────────────────────────────────────────────────
      const where: Prisma.AuditLogWhereInput = {}

      if (actorId)    where.actorId    = actorId
      if (entityType) where.entityType = { equals: entityType, mode: 'insensitive' }
      if (action)     where.action     = { equals: action,     mode: 'insensitive' }

      if (start || end) {
        where.occurredAt = {}
        if (start) where.occurredAt.gte = new Date(start + 'T00:00:00Z')
        if (end)   where.occurredAt.lte = new Date(end   + 'T23:59:59.999Z')
      }

      // ── Query in parallel ─────────────────────────────────────────────────
      const [rows, total] = await Promise.all([
        db.auditLog.findMany({
          where,
          orderBy: { occurredAt: 'desc' },
          skip,
          take: limit,
          select: {
            id:          true,
            entityType:  true,
            entityId:    true,
            entityLabel: true,
            action:      true,
            actorId:     true,
            actorName:   true,
            actorRole:   true,
            actorEmail:  true,
            oldValues:   true,
            newValues:   true,
            ipAddress:   true,
            occurredAt:  true,
          },
        }),
        db.auditLog.count({ where }),
      ])

      return reply.code(200).send({
        success: true,
        data: rows,
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      })
    },
  )
}
