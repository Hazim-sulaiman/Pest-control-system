// =============================================================================
// Scheduling Routes — apps/api/src/modules/scheduling/schedule.routes.ts
//
// Prefix: /api/schedule  (registered in server.ts)
//
// Endpoints:
//   GET    /api/schedule/calendar           — week/day calendar view
//   GET    /api/schedule/inspectors/load    — inspector capacity for a date
//   POST   /api/schedule/unavailability     — mark inspector unavailable
//   DELETE /api/schedule/unavailability/:id — remove unavailability record
// =============================================================================

import { FastifyInstance }    from 'fastify'
import { authenticate }       from '../../middleware/authenticate'
import { authorize }          from '../../middleware/authorize'
import { z }                  from 'zod'
import {
  calendarQuerySchema,
  inspectorLoadQuerySchema,
  createUnavailabilityBodySchema,
  deleteUnavailabilityParamsSchema,
  listUnavailabilityQuerySchema,
} from './scheduling.schema'
import {
  SchedulingError,
  getCalendarView,
  getInspectorLoad,
  createUnavailability,
  deleteUnavailability,
  listUnavailability,
} from './scheduling.service'

export async function scheduleRoutes(app: FastifyInstance) {
  // All scheduling routes require authentication
  app.addHook('preHandler', authenticate)

  // ── GET /api/schedule/calendar ─────────────────────────────────────────────
  // Returns scheduled complaints grouped by inspector for a date range.
  // Requires: schedule:read
  app.get('/calendar', {
    preHandler: authorize('schedule:read', 'schedule:manage'),
  }, async (req, reply) => {
    const parsed = calendarQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid query' },
      })
    }

    // Validate date range — max 31 days
    const start = new Date(parsed.data.start)
    const end   = new Date(parsed.data.end)
    if (end < start) {
      return reply.code(400).send({
        success: false,
        error: { code: 'INVALID_RANGE', message: 'end must be >= start' },
      })
    }
    const diffDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)
    if (diffDays > 31) {
      return reply.code(400).send({
        success: false,
        error: { code: 'RANGE_TOO_LARGE', message: 'Date range cannot exceed 31 days' },
      })
    }

    const data = await getCalendarView(parsed.data)
    return reply.send({ success: true, data })
  })

  // ── GET /api/schedule/inspectors/load ─────────────────────────────────────
  // Returns all inspectors with their scheduled complaint count for a date.
  // Requires: schedule:read or schedule:manage
  app.get('/inspectors/load', {
    preHandler: authorize('schedule:read', 'schedule:manage'),
  }, async (req, reply) => {
    const parsed = inspectorLoadQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid query' },
      })
    }

    const data = await getInspectorLoad(parsed.data)
    return reply.send({ success: true, data })
  })

  // ── GET /api/schedule/unavailability ──────────────────────────────────────
  // List unavailability records for a specific inspector (next 90 days by default).
  // Requires: schedule:manage
  app.get('/unavailability', {
    preHandler: authorize('schedule:manage'),
  }, async (req, reply) => {
    const parsed = listUnavailabilityQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid query' },
      })
    }
    try {
      const data = await listUnavailability(
        parsed.data.inspectorId,
        parsed.data.from,
        parsed.data.to,
      )
      return reply.send({ success: true, data })
    } catch (err) {
      if (err instanceof SchedulingError) {
        return reply.code(err.httpStatus).send({
          success: false,
          error: { code: err.code, message: err.message },
        })
      }
      throw err
    }
  })

  // ── POST /api/schedule/unavailability ─────────────────────────────────────
  // Mark an inspector as unavailable on a date.
  // Requires: schedule:manage
  app.post('/unavailability', {
    preHandler: authorize('schedule:manage'),
  }, async (req, reply) => {
    const parsed = createUnavailabilityBodySchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid body' },
      })
    }

    try {
      const data = await createUnavailability(parsed.data, req.user!.sub)
      return reply.code(201).send({ success: true, data })
    } catch (err) {
      if (err instanceof SchedulingError) {
        return reply.code(err.httpStatus).send({
          success: false,
          error: { code: err.code, message: err.message },
        })
      }
      throw err
    }
  })

  // ── DELETE /api/schedule/unavailability/:id ───────────────────────────────
  // Remove an unavailability record.
  // Requires: schedule:manage
  app.delete('/unavailability/:id', {
    preHandler: authorize('schedule:manage'),
  }, async (req, reply) => {
    const parsed = deleteUnavailabilityParamsSchema.safeParse(req.params)
    if (!parsed.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'id must be a valid UUID' },
      })
    }

    try {
      const data = await deleteUnavailability(parsed.data.id, req.user!.sub)
      return reply.send({ success: true, data })
    } catch (err) {
      if (err instanceof SchedulingError) {
        return reply.code(err.httpStatus).send({
          success: false,
          error: { code: err.code, message: err.message },
        })
      }
      throw err
    }
  })
}
