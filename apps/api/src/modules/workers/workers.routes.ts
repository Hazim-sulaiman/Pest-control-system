// =============================================================================
// Workers Routes — /api/workers
//
// GET  /api/workers         → list all workers (any authenticated user)
// POST /api/workers         → create a worker  (COORDINATOR / SUPERVISOR +)
// =============================================================================

import { z }              from 'zod'
import { FastifyInstance } from 'fastify'
import { authenticate }   from '../../middleware/authenticate'
import { listWorkers, createWorker } from './workers.service'

export async function workersRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── GET /api/workers ───────────────────────────────────────────────────────
  app.get('/', async (_req, reply) => {
    const workers = await listWorkers()
    return reply.send({ success: true, data: workers })
  })

  // ── POST /api/workers ──────────────────────────────────────────────────────
  app.post('/', async (req, reply) => {
    const schema = z.object({
      fullName: z.string().trim().min(1, 'fullName is required').max(200),
    })
    const parse = schema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'fullName is required and must be a non-empty string' },
      })
    }
    const worker = await createWorker(parse.data.fullName)
    return reply.code(201).send({ success: true, data: worker })
  })
}
