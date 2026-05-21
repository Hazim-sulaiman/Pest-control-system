// =============================================================================
// Complaints Routes — apps/api/src/modules/complaints/complaints.routes.ts
//
// HTTP layer: validation → service call → response.
// Business logic lives in complaints.service.ts.
// =============================================================================

import { FastifyInstance } from 'fastify'
import { authenticate }    from '../../middleware/authenticate'
import { authorize }       from '../../middleware/authorize'
import { writeAuditLog }   from '../../middleware/auditLogger'
import { fieldReportsRoutes } from '../field-reports/field-reports.routes'
import {
  createComplaintBodySchema,
  listComplaintsQuerySchema,
  updateStatusBodySchema,
  assignComplaintBodySchema,
  approveComplaintBodySchema,
  closeComplaintBodySchema,
  postponeComplaintBodySchema,
  cancelComplaintBodySchema,
} from './complaints.schema'
import {
  createComplaint,
  listComplaints,
  getComplaintDetail,
  getComplaintStats,
  getMyTasks,
  updateComplaintStatus,
  assignComplaint,
  approveComplaint,
  closeComplaint,
  postponeComplaint,
  cancelComplaint,
  ComplaintError,
} from './complaints.service'
import { FieldReportError } from '../field-reports/field-reports.service'
import {
  SchedulingError,
  scheduleComplaint,
  rescheduleComplaint,
  unscheduleComplaint,
} from '../scheduling/scheduling.service'
import {
  scheduleComplaintBodySchema,
  rescheduleComplaintBodySchema,
  unscheduleComplaintBodySchema,
} from '../scheduling/scheduling.schema'

// ── Shared error handler ──────────────────────────────────────────────────────
function handleError(err: unknown, req: Parameters<typeof writeAuditLog>[0]['req'], reply: any) {
  if (err instanceof SchedulingError) {
    return reply.code(err.httpStatus).send({
      success: false,
      error: { code: err.code, message: err.message, conflicts: err.conflicts ?? [] },
    })
  }
  if (err instanceof ComplaintError || err instanceof FieldReportError) {
    return reply.code(err.httpStatus).send({
      success: false,
      error: { code: err.code, message: err.message, ...(err.extra ?? {}) },
    })
  }
  req.log.error(err, 'Unexpected error in complaints route')
  return reply.code(500).send({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  })
}

export async function complaintsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)


  // ── POST /api/complaints ───────────────────────────────────────────────────
  app.post('/', { preHandler: authorize('complaints:create') }, async (req, reply) => {
    const parse = createComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const result = await createComplaint(parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    result.complaint.id,
        entityLabel: result.complaint.complaintNumber,
        action:      'created',
        newValues: {
          status:   result.complaint.status,
          severity: result.complaint.severity,
          pestType: result.complaint.pestType.name,
        },
      })

      const response: Record<string, unknown> = { success: true, data: result.complaint }

      if (result.duplicateWarnings.length > 0) {
        const count = result.duplicateWarnings.length
        response['warnings'] = [{
          code:    'POSSIBLE_DUPLICATE',
          message: `There ${count === 1 ? 'is' : 'are'} ${count} open complaint${count === 1 ? '' : 's'} at this address for the same pest type.`,
          data:    result.duplicateWarnings,
        }]
      }

      return reply.code(201).send(response)

    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── GET /api/complaints/stats ─────────────────────────────────────────────
  // read:own users get stats scoped to their assigned complaints
  app.get('/stats', { preHandler: authorize('complaints:read:all', 'complaints:read:own') }, async (req, reply) => {
    const scopedTo = req.user.permissions.includes('complaints:read:all') ? undefined : req.user.sub
    try {
      const stats = await getComplaintStats(scopedTo)
      return reply.send({ success: true, data: stats })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── GET /api/complaints ────────────────────────────────────────────────────
  // read:own users only see complaints assigned to them
  app.get('/', { preHandler: authorize('complaints:read:all', 'complaints:read:own') }, async (req, reply) => {
    const parse = listComplaintsQuerySchema.safeParse(req.query)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid query parameters', details: parse.error.flatten() },
      })
    }

    const query = parse.data
    // If user can only read their own, force-filter to their assignments
    if (!req.user.permissions.includes('complaints:read:all')) {
      query.assignedTo = req.user.sub
    }

    try {
      const result = await listComplaints(query)
      return reply.send({ success: true, data: result })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── GET /api/complaints/my-tasks ──────────────────────────────────────────
  // Inspector personal task dashboard — categorises the calling inspector's
  // complaints into overdue / today / follow-up buckets.
  // MUST stay before GET /:id so the literal path is matched first.
  app.get('/my-tasks', { preHandler: authorize('complaints:read:own') }, async (req, reply) => {
    try {
      const data = await getMyTasks(req.user.sub)
      return reply.send({ success: true, data })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── GET /api/complaints/:id ────────────────────────────────────────────────
  // read:own users may only view complaints assigned to them
  app.get('/:id', { preHandler: authorize('complaints:read:all', 'complaints:read:own') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    try {
      const complaint = await getComplaintDetail(id)

      if (
        !req.user.permissions.includes('complaints:read:all') &&
        complaint.assignedToUser?.id !== req.user.sub
      ) {
        return reply.code(403).send({
          success: false,
          error: { code: 'INSUFFICIENT_PERMISSIONS', message: 'You can only view complaints assigned to you' },
        })
      }

      return reply.send({ success: true, data: complaint })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── PATCH /api/complaints/:id/status ──────────────────────────────────────
  // Privileged roles (complaints:read:all) can make any valid transition.
  // Inspectors (complaints:read:own) may only transition their own complaints
  // from ASSIGNED → IN_PROGRESS (the "start inspection" action).
  app.patch('/:id/status', { preHandler: authorize('complaints:read:all', 'complaints:read:own') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = updateStatusBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    // Inspector-specific guard: may only set their own complaints to IN_PROGRESS
    if (!req.user.permissions.includes('complaints:read:all')) {
      if (parse.data.status !== 'IN_PROGRESS') {
        return reply.code(403).send({
          success: false,
          error: { code: 'INSUFFICIENT_PERMISSIONS', message: 'Inspectors may only transition complaints to IN_PROGRESS' },
        })
      }
      const complaint = await getComplaintDetail(id).catch(() => null)
      if (!complaint || complaint.assignedToUser?.id !== req.user.sub) {
        return reply.code(403).send({
          success: false,
          error: { code: 'INSUFFICIENT_PERMISSIONS', message: 'You can only start inspections on complaints assigned to you' },
        })
      }
    }

    try {
      const updated = await updateComplaintStatus(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    updated.id,
        entityLabel: updated.complaintNumber,
        action:      'status_changed',
        newValues:   { status: parse.data.status, notes: parse.data.notes },
      })

      return reply.send({ success: true, data: updated })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── POST /api/complaints/:id/assign ───────────────────────────────────────
  app.post('/:id/assign', { preHandler: authorize('complaints:assign') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = assignComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const updated = await assignComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    updated.id,
        entityLabel: updated.complaintNumber,
        action:      'assigned',
        newValues:   { inspectorId: parse.data.inspectorId },
      })

      return reply.send({ success: true, data: updated })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── POST /api/complaints/:id/close ────────────────────────────────────────
  app.post('/:id/close', { preHandler: authorize('complaints:close') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = closeComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const updated = await closeComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    updated.id,
        entityLabel: updated.complaintNumber,
        action:      'closed',
        newValues:   { status: 'CLOSED', notes: parse.data.notes },
      })

      return reply.send({ success: true, data: updated })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })

  // ── POST /api/complaints/:id/approve ──────────────────────────────────────
  app.post('/:id/approve', { preHandler: authorize('complaints:approve') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = approveComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const updated = await approveComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    updated.id,
        entityLabel: updated.complaintNumber,
        action:      parse.data.decision === 'APPROVED' ? 'approved' : 'returned',
        newValues:   { decision: parse.data.decision, notes: parse.data.notes },
      })

      return reply.send({ success: true, data: updated })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })

  // ── POST /api/complaints/:id/postpone ────────────────────────────────────
  app.post('/:id/postpone', { preHandler: authorize('complaints:postpone') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = postponeComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const updated = await postponeComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    updated.id,
        entityLabel: updated.complaintNumber,
        action:      'postponed',
        newValues:   { status: 'POSTPONED', reason: parse.data.reason },
      })

      return reply.send({ success: true, data: updated })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── POST /api/complaints/:id/cancel ──────────────────────────────────────
  app.post('/:id/cancel', { preHandler: authorize('complaints:cancel') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = cancelComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: parse.error.flatten() },
      })
    }

    try {
      const updated = await cancelComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    updated.id,
        entityLabel: updated.complaintNumber,
        action:      'cancelled',
        newValues:   { status: 'CANCELLED', reason: parse.data.reason },
      })

      return reply.send({ success: true, data: updated })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── POST /api/complaints/:id/schedule ────────────────────────────────────
  // Sets scheduledDate + scheduledTimeWindow on an ASSIGNED complaint.
  // Runs conflict detection; returns 409 with conflicts[] if blocked.
  app.post('/:id/schedule', { preHandler: authorize('complaints:assign', 'schedule:manage') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = scheduleComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parse.error.issues[0]?.message ?? 'Invalid body' },
      })
    }

    try {
      const data = await scheduleComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    id,
        entityLabel: id,
        action:      'scheduled',
        newValues:   { scheduledDate: parse.data.scheduledDate, scheduledTimeWindow: parse.data.scheduledTimeWindow },
      })

      return reply.send({ success: true, data })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── POST /api/complaints/:id/reschedule ───────────────────────────────────
  // Updates scheduledDate/Window. Runs conflict detection excluding self.
  app.post('/:id/reschedule', { preHandler: authorize('complaints:assign', 'schedule:manage') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = rescheduleComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parse.error.issues[0]?.message ?? 'Invalid body' },
      })
    }

    try {
      const data = await rescheduleComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    id,
        entityLabel: id,
        action:      'rescheduled',
        newValues:   { scheduledDate: parse.data.scheduledDate, scheduledTimeWindow: parse.data.scheduledTimeWindow, reason: parse.data.reason },
      })

      return reply.send({ success: true, data })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── POST /api/complaints/:id/unschedule ───────────────────────────────────
  // Clears scheduledDate and scheduledTimeWindow.
  app.post('/:id/unschedule', { preHandler: authorize('complaints:assign', 'schedule:manage') }, async (req, reply) => {
    const { id } = req.params as { id: string }

    const parse = unscheduleComplaintBodySchema.safeParse(req.body)
    if (!parse.success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parse.error.issues[0]?.message ?? 'Invalid body' },
      })
    }

    try {
      const data = await unscheduleComplaint(id, parse.data, req.user.sub)

      writeAuditLog({
        req,
        entityType:  'complaint',
        entityId:    id,
        entityLabel: id,
        action:      'unscheduled',
        newValues:   { reason: parse.data.reason },
      })

      return reply.send({ success: true, data })
    } catch (err) {
      return handleError(err, req, reply)
    }
  })


  // ── /api/complaints/:complaintId/field-reports (sub-router) ─────────────
  // Passes :id as :complaintId into the nested routes
  app.register(
    (sub, _opts, done) => {
      fieldReportsRoutes(sub).then(() => done())
    },
    { prefix: '/:complaintId/field-reports' },
  )
}
