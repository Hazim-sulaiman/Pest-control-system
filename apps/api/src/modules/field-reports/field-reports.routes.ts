// =============================================================================
// Field Reports Routes
//
// Registered as a sub-router under /api/complaints/:complaintId/field-reports
// in complaints.routes.ts.
// =============================================================================

import { FastifyInstance } from 'fastify'
import { authenticate }    from '../../middleware/authenticate'
import { writeAuditLog }   from '../../middleware/auditLogger'
import { createFieldReportBodySchema,
         updateFieldReportBodySchema } from './field-reports.schema'
import {
  createFieldReport,
  updateFieldReport,
  listFieldReports,
  FieldReportError,
} from './field-reports.service'

function handleError(err: unknown, req: any, reply: any) {
  if (err instanceof FieldReportError) {
    return reply.code(err.httpStatus).send({
      success: false,
      error: { code: err.code, message: err.message, ...(err.extra ?? {}) },
    })
  }
  req.log.error(err, 'Unexpected error in field-reports route')
  return reply.code(500).send({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  })
}

export async function fieldReportsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── POST /api/complaints/:complaintId/field-reports ────────────────────────
  // Permissions: INSPECTOR (assigned), COORDINATOR, SUPERVISOR
  app.post('/', async (req, reply) => {
    const { complaintId } = req.params as { complaintId: string }

    const parse = createFieldReportBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const report = await createFieldReport(
        complaintId,
        parse.data,
        req.user.sub,
        req.user.role,
      )

      writeAuditLog({
        req,
        entityType:  'field_report',
        entityId:    report.id,
        entityLabel: complaintId,
        action:      'submitted',
        newValues: {
          visitDate:        parse.data.visitDate,
          followUpRequired: parse.data.followUpRequired,
          followUpDueDate:  report.followUpDueDate,
        },
      })

      return reply.code(201).send({ success: true, data: report })

    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── PATCH /api/complaints/:complaintId/field-reports/:id ──────────────────
  // Permissions: owning inspector OR privileged role (COORDINATOR+)
  app.patch('/:id', async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = updateFieldReportBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const report = await updateFieldReport(id, parse.data, req.user.sub, req.user.role)
      return reply.code(200).send({ success: true, data: report })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })

  // ── GET /api/complaints/:complaintId/field-reports ─────────────────────────
  // Permissions: any authenticated user with complaints:read:all
  app.get('/', async (req, reply) => {
    const { complaintId } = req.params as { complaintId: string }

    try {
      const reports = await listFieldReports(complaintId)
      return reply.send({ success: true, data: reports })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })
}
