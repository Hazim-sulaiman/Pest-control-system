// =============================================================================
// Notifications Routes
//
// GET  /api/notifications           — current user's notifications (latest 50)
// PATCH /api/notifications/:id/read — mark a single notification as read
// =============================================================================

import { FastifyInstance } from 'fastify'
import { authenticate }   from '../../middleware/authenticate'
import {
  getUserNotifications,
  markNotificationRead,
} from './notifications.service'

export async function notificationsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── GET /api/notifications ────────────────────────────────────────────────
  app.get('/', async (req, reply) => {
    try {
      const data = await getUserNotifications(req.user.sub)
      return reply.send({ success: true, data })
    } catch (err) {
      req.log.error(err, '[notifications] failed to fetch')
      return reply.code(500).send({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to fetch notifications' },
      })
    }
  })

  // ── PATCH /api/notifications/:id/read ─────────────────────────────────────
  app.patch('/:id/read', async (req, reply) => {
    const { id } = req.params as { id: string }
    try {
      const data = await markNotificationRead(id, req.user.sub)
      if (!data) {
        return reply.code(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Notification not found' },
        })
      }
      return reply.send({ success: true, data })
    } catch (err) {
      req.log.error(err, '[notifications] failed to mark read')
      return reply.code(500).send({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to update notification' },
      })
    }
  })
}
