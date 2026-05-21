// =============================================================================
// Reports Routes — apps/api/src/modules/reports/reports.routes.ts
// =============================================================================

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { authenticate }        from '../../middleware/authenticate'
import { authorize }           from '../../middleware/authorize'
import { reportFiltersSchema } from './reports.schema'
import * as ReportsService     from './reports.service'

function sendValidationError(reply: FastifyReply, details: unknown) {
  return reply.code(400).send({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: 'Invalid query parameters', details },
  })
}

function handleError(req: FastifyRequest, reply: FastifyReply, err: unknown) {
  req.log.error(err, '[reports] unexpected error')
  return reply.code(500).send({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  })
}

// ── Route factory — validate + call service + reply ────────────────────────────
function makeRoute(
  svcFn: (f: ReturnType<typeof reportFiltersSchema.parse>) => Promise<unknown>,
) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = reportFiltersSchema.safeParse(req.query)
    if (!parsed.success) return sendValidationError(reply, parsed.error.flatten().fieldErrors)
    try {
      const data = await svcFn(parsed.data)
      return reply.code(200).send({ success: true, data })
    } catch (err) {
      return handleError(req, reply, err)
    }
  }
}

export async function reportsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  const guard = { preHandler: authorize('reports:read') }

  // Phase 1 ──────────────────────────────────────────────────────────────────
  app.get('/kpis',                  guard, makeRoute(ReportsService.getKpis))
  app.get('/complaints-by-status',  guard, makeRoute(ReportsService.getComplaintsByStatus))
  app.get('/inspector-productivity',guard, makeRoute(ReportsService.getInspectorProductivity))

  // Phase 2A ─────────────────────────────────────────────────────────────────
  app.get('/response-time',         guard, makeRoute(ReportsService.getResponseTime))
  app.get('/follow-up-completion',  guard, makeRoute(ReportsService.getFollowUpCompletion))

  // Phase 2 stubs ────────────────────────────────────────────────────────────
  app.get('/complaints-by-area',  guard, async () => ({ success: true, data: [] }))
  app.get('/repeat-infestations', guard, async () => ({ success: true, data: [] }))
  app.get('/export', { preHandler: authorize('reports:export') }, async () => ({
    success: true, data: null,
  }))

  // Workers analytics ────────────────────────────────────────────────────────
  app.get('/workers', guard, async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      const { from, to } = req.query as { from?: string; to?: string }
      const data = await ReportsService.getWorkersAnalytics(from, to)
      return reply.code(200).send({ success: true, data })
    } catch (err) {
      return handleError(req, reply, err)
    }
  })

  // Worker–Inspector collaboration matrix ────────────────────────────────────
  app.get('/workers-inspectors', guard, async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      const { from, to } = req.query as { from?: string; to?: string }
      const data = await ReportsService.getWorkersInspectorsMatrix(from, to)
      return reply.code(200).send({ success: true, data })
    } catch (err) {
      return handleError(req, reply, err)
    }
  })

  // Worker drill-down ─────────────────────────────────────────────────────────
  app.get('/workers/:workerId/details', guard, async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      const { workerId } = req.params as { workerId: string }
      const { from, to } = req.query as { from?: string; to?: string }
      const data = await ReportsService.getWorkerDetails(workerId, from, to)
      return reply.code(200).send({ success: true, data })
    } catch (err) {
      return handleError(req, reply, err)
    }
  })

  // Day vs Night field-report distribution ────────────────────────────────────
  app.get('/work-period', guard, async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      const data = await ReportsService.getWorkPeriodStats()
      return reply.code(200).send({ success: true, data })
    } catch (err) {
      return handleError(req, reply, err)
    }
  })
}
