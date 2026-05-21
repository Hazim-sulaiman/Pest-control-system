// =============================================================================
// Field Reports Service
//
// Business rules:
//   1. Complaint must be ASSIGNED
//   2. Actor must be the assigned inspector OR a COORDINATOR/SUPERVISOR
//   3. followUpRequired = true:
//        · followUpDueDate = visitDate + pestType.followUpDays
//        · Create follow_ups row (UNIQUE on fieldReportId prevents double-creation)
//        · Transition complaint → PENDING_FOLLOW_UP
//   4. followUpRequired = false:
//        · followUpDueDate = null
//        · Transition complaint → RESOLVED
//   5. RESOLVED guard (called from complaints.service.updateComplaintStatus):
//        · Block if any incomplete follow-ups exist
//
// WHY NO TRIGGERS HERE?
//   The follow-up logic is conditional on followUpRequired, which comes from the
//   application request — not a DB-level fact. A trigger would have to read a
//   session variable, making it harder to test and harder to debug. Service-layer
//   code is explicit and testable.
// =============================================================================

import { db, setAuditContext }                       from '../../lib/prisma'
import { PrismaClient }                              from '@prisma/client'
import type { CreateFieldReportBody,
              UpdateFieldReportBody }                from './field-reports.schema'
import { notifySupervisors }                         from '../notifications/notifications.service'

type TxClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>

// ── Equipment / material item insertion (Phase 5) ────────────────────────────
// Inserts one field_report_items row per element in body.items.
// Called from both code paths inside createFieldReport's transaction.
// Silently no-ops when items is undefined or empty (backward-compatible).

async function insertReportItems(
  tx:            TxClient,
  fieldReportId: string,
  items:         CreateFieldReportBody['items'],
) {
  if (!items?.length) return
  for (const item of items) {
    await tx.fieldReportItem.create({
      data: {
        fieldReportId,
        equipmentMaterialId: item.equipmentMaterialId,
        quantity:            item.quantity,
        unit:                item.unit,
        mixingType:          item.mixingType     ?? null,
        mixingQuantity:      item.mixingQuantity  ?? null,
        materialName:        item.materialName    ?? null,
      },
    })
  }
}

// ── Worker linking ─────────────────────────────────────────────────────────────
// Prisma's implicit M2M `connect` inside an interactive transaction can behave
// unexpectedly with the pg driver adapter. We use raw SQL instead — the join
// table structure is stable and the SQL is trivially simple.
async function linkWorkers(tx: TxClient, fieldReportId: string, workerIds: string[]) {
  if (!workerIds.length) return
  for (const workerId of workerIds) {
    await tx.$executeRaw`
      INSERT INTO "_FieldReportWorkers" ("A", "B")
      VALUES (${fieldReportId}::uuid, ${workerId}::uuid)
      ON CONFLICT DO NOTHING
    `
  }
}

// ── Custom error ──────────────────────────────────────────────────────────────

export class FieldReportError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code:       string,
    message:                    string,
    public readonly extra?:     Record<string, unknown>,
  ) {
    super(message)
    this.name = 'FieldReportError'
  }
}

// ── Roles allowed to submit field reports (beyond the assigned inspector) ────

const PRIVILEGED_ROLES = ['COORDINATOR', 'SUPERVISOR', 'DIRECTOR', 'SYSTEM_ADMIN'] as const

// ── Prisma select for field report responses ──────────────────────────────────

const FIELD_REPORT_SELECT = {
  id:               true,
  complaintId:      true,
  visitDate:        true,
  findings:         true,
  treatmentApplied: true,
  chemicalsUsed:    true,
  areaSqm:          true,
  followUpRequired: true,
  followUpDueDate:  true,
  workPeriod:       true,
  executedAt:       true,
  workers: {
    select: { id: true, fullName: true },
  },
  notes:            true,
  submittedAt:      true,
  createdAt:        true,
  inspector: {
    select: { id: true, fullName: true, role: true },
  },
  followUp: {
    select: { id: true, dueDate: true, completedAt: true, notes: true },
  },
  // Equipment / material items — new in Phase 5; [] for all pre-existing reports
  items: {
    select: {
      id:            true,
      quantity:      true,
      unit:          true,
      mixingType:    true,
      mixingQuantity:true,
      materialName:  true,
      equipmentMaterial: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
} as const


// =============================================================================
// createFieldReport()
// =============================================================================

export async function createFieldReport(
  complaintId: string,
  body:        CreateFieldReportBody,
  actorId:     string,
  actorRole:   string,
) {
  // ── Load complaint with pest type (need followUpDays) ─────────────────────
  const complaint = await db.complaint.findUnique({
    where:  { id: complaintId },
    select: {
      id:              true,
      complaintNumber: true,
      status:          true,
      assignedTo:      true,
      pestType: { select: { id: true, followUpDays: true } },
    },
  })

  if (!complaint) {
    throw new FieldReportError(404, 'NOT_FOUND', `Complaint ${complaintId} not found`)
  }

  // ── Status guard ──────────────────────────────────────────────────────────
  // ASSIGNED / IN_PROGRESS: initial inspection report (inspector may start before submitting)
  // PENDING_FOLLOW_UP:      follow-up visit report — closes the open follow-up and resolves
  if (
    complaint.status !== 'ASSIGNED' &&
    complaint.status !== 'IN_PROGRESS' &&
    complaint.status !== 'PENDING_FOLLOW_UP'
  ) {
    throw new FieldReportError(422, 'WRONG_STATUS',
      `Complaint ${complaint.complaintNumber} must be ASSIGNED, IN_PROGRESS, or PENDING_FOLLOW_UP to submit a field report. ` +
      `Current status: ${complaint.status}`)
  }

  // ── Permission guard ──────────────────────────────────────────────────────
  // Inspector must be the one assigned, OR the actor must have a privileged role
  const isAssignedInspector = complaint.assignedTo === actorId
  const isPrivileged = PRIVILEGED_ROLES.includes(actorRole as typeof PRIVILEGED_ROLES[number])

  if (!isAssignedInspector && !isPrivileged) {
    throw new FieldReportError(403, 'FORBIDDEN',
      `Only the assigned inspector or a coordinator/supervisor can submit field reports for ` +
      `${complaint.complaintNumber}`)
  }

  // ── workPeriod guard (belt-and-suspenders; Zod already enforces this) ────────
  if (!body.workPeriod) {
    throw new FieldReportError(400, 'VALIDATION_ERROR', 'workPeriod is required (DAY or NIGHT)')
  }

  // ── Compute follow-up due date ─────────────────────────────────────────────
  // visitDate (YYYY-MM-DD string) + pestType.followUpDays
  let followUpDueDate: Date | null = null

  if (body.followUpRequired) {
    const visit = new Date(body.visitDate)
    visit.setDate(visit.getDate() + complaint.pestType.followUpDays)
    followUpDueDate = visit
  }

  // ── Execute in a single transaction ───────────────────────────────────────
  // State machine transitions handled here:
  //   ASSIGNED/IN_PROGRESS + followUpRequired=true  → PENDING_FOLLOW_UP  (creates follow_up row)
  //   ASSIGNED/IN_PROGRESS + followUpRequired=false → RESOLVED
  //   PENDING_FOLLOW_UP    (any followUpRequired)   → RESOLVED            (closes open follow-up)
  //
  // All paths recorded by DB trigger trg_record_status_history.
  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    if (complaint.status === 'PENDING_FOLLOW_UP') {
      // ── Follow-up visit: close the pending follow-up and resolve ─────────
      // followUpRequired on this report is always treated as false — the
      // correct way to request another follow-up is to reopen a new inspection,
      // not to chain follow-ups indefinitely.
      const followUpReport = await tx.fieldReport.create({
        data: {
          complaintId,
          inspectorId:      actorId,
          visitDate:        new Date(body.visitDate),
          findings:         body.findings,
          treatmentApplied: body.treatmentApplied,
          chemicalsUsed:    body.chemicalsUsed ?? null,
          areaSqm:          body.areaSqm       ?? null,
          followUpRequired: false,
          followUpDueDate:  null,
          workPeriod:       body.workPeriod    ?? null,
          executedAt:       body.executedAt    ? new Date(body.executedAt) : null,
          notes:            body.notes          ?? null,
        },
        select: { id: true },
      })
      await linkWorkers(tx, followUpReport.id, body.workers ?? [])
      await insertReportItems(tx, followUpReport.id, body.items)

      // Close any open follow-up rows for this complaint
      await tx.followUp.updateMany({
        where: { parentComplaintId: complaintId, completedAt: null },
        data:  { completedAt: new Date() },
      })

      // PENDING_FOLLOW_UP → RESOLVED
      await tx.complaint.update({
        where: { id: complaintId },
        data:  {
          status:     'RESOLVED',
          resolvedAt: new Date(),
          resolvedBy: actorId,
        },
      })
    } else {
      // ── Initial inspection report (complaint.status === 'ASSIGNED') ──────
      const report = await tx.fieldReport.create({
        data: {
          complaintId,
          inspectorId:      actorId,
          visitDate:        new Date(body.visitDate),
          findings:         body.findings,
          treatmentApplied: body.treatmentApplied,
          chemicalsUsed:    body.chemicalsUsed    ?? null,
          areaSqm:          body.areaSqm          ?? null,
          followUpRequired: body.followUpRequired,
          followUpDueDate,
          workPeriod:       body.workPeriod        ?? null,
          executedAt:       body.executedAt        ? new Date(body.executedAt) : null,
          notes:            body.notes             ?? null,
        },
        select: { id: true },
      })
      await linkWorkers(tx, report.id, body.workers ?? [])
      await insertReportItems(tx, report.id, body.items)

      if (body.followUpRequired && followUpDueDate) {
        // 2a. ASSIGNED → PENDING_FOLLOW_UP + create follow_up row
        await tx.complaint.update({
          where: { id: complaintId },
          data:  { status: 'PENDING_FOLLOW_UP' },
        })

        await tx.followUp.create({
          data: {
            parentComplaintId: complaintId,
            fieldReportId:     report.id,
            dueDate:           followUpDueDate,
          },
        })
      } else {
        // 2b. ASSIGNED → RESOLVED directly (no follow-up needed)
        await tx.complaint.update({
          where: { id: complaintId },
          data:  {
            status:     'RESOLVED',
            resolvedAt: new Date(),
            resolvedBy: actorId,
          },
        })
      }
    }
  })

  // ── Notify supervisors based on the status transition (fire-and-forget) ────
  // Three paths leave the transaction above:
  //   PENDING_FOLLOW_UP path → always RESOLVED
  //   Initial report + followUpRequired=true  → PENDING_FOLLOW_UP
  //   Initial report + followUpRequired=false → RESOLVED
  if (complaint.status === 'PENDING_FOLLOW_UP') {
    // Follow-up visit completed → complaint resolved
    void notifySupervisors({
      title:       'Complaint resolved',
      message:     `Complaint ${complaint.complaintNumber} has been resolved.`,
      type:        'COMPLAINT_RESOLVED',
      complaintId,
    }).catch(() => {})
  } else if (body.followUpRequired) {
    // Initial report requested a follow-up visit
    void notifySupervisors({
      title:       'Complaint requires follow-up',
      message:     `Complaint ${complaint.complaintNumber} requires follow-up.`,
      type:        'FOLLOW_UP_REQUIRED',
      complaintId,
    }).catch(() => {})
  } else {
    // Initial report resolved the complaint directly
    void notifySupervisors({
      title:       'Complaint resolved',
      message:     `Complaint ${complaint.complaintNumber} has been resolved.`,
      type:        'COMPLAINT_RESOLVED',
      complaintId,
    }).catch(() => {})
  }

  // Re-fetch the created report with all joins
  return getLatestFieldReport(complaintId)
}


// =============================================================================
// updateFieldReport()
// =============================================================================

export async function updateFieldReport(
  fieldReportId: string,
  body:          UpdateFieldReportBody,
  actorId:       string,
  actorRole:     string,
) {
  // ── Load the field report ─────────────────────────────────────────────────
  const report = await db.fieldReport.findUnique({
    where:  { id: fieldReportId },
    select: { id: true, inspectorId: true, complaintId: true },
  })

  if (!report) {
    throw new FieldReportError(404, 'NOT_FOUND', `Field report ${fieldReportId} not found`)
  }

  // ── Ownership guard ────────────────────────────────────────────────────────
  const isOwner      = report.inspectorId === actorId
  const isPrivileged = PRIVILEGED_ROLES.includes(actorRole as typeof PRIVILEGED_ROLES[number])

  if (!isOwner && !isPrivileged) {
    throw new FieldReportError(403, 'FORBIDDEN',
      'You can only edit field reports you submitted yourself')
  }

  // ── Build update payload (only provided fields) ───────────────────────────
  const data: Record<string, unknown> = {}
  if (body.findings         !== undefined) data.findings         = body.findings
  if (body.treatmentApplied !== undefined) data.treatmentApplied = body.treatmentApplied
  if (body.chemicalsUsed    !== undefined) data.chemicalsUsed    = body.chemicalsUsed ?? null
  if (body.areaSqm          !== undefined) data.areaSqm          = body.areaSqm       ?? null
  if (body.notes            !== undefined) data.notes            = body.notes          ?? null
  if (body.workPeriod       !== undefined) data.workPeriod       = body.workPeriod     ?? null
  if (body.executedAt       !== undefined) {
    data.executedAt = body.executedAt ? new Date(body.executedAt) : null
  }

  // ── Execute in transaction ─────────────────────────────────────────────────
  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    // Update scalar fields
    await tx.fieldReport.update({
      where: { id: fieldReportId },
      data:  data as Parameters<typeof tx.fieldReport.update>[0]['data'],
    })

    // Re-link workers if provided
    if (body.workers !== undefined) {
      // Delete all existing links for this report
      await tx.$executeRaw`
        DELETE FROM "_FieldReportWorkers" WHERE "A" = ${fieldReportId}::uuid
      `
      // Insert the new set
      await linkWorkers(tx, fieldReportId, body.workers)
    }
  })

  // Re-fetch with full select
  return db.fieldReport.findFirstOrThrow({
    where:   { id: fieldReportId },
    select:  FIELD_REPORT_SELECT,
  })
}


// =============================================================================
// listFieldReports()
// =============================================================================

export async function listFieldReports(complaintId: string) {
  const exists = await db.complaint.findUnique({
    where:  { id: complaintId },
    select: { id: true, complaintNumber: true },
  })

  if (!exists) {
    throw new FieldReportError(404, 'NOT_FOUND', `Complaint ${complaintId} not found`)
  }

  return db.fieldReport.findMany({
    where:   { complaintId },
    orderBy: { submittedAt: 'desc' },
    select:  FIELD_REPORT_SELECT,
  })
}


// =============================================================================
// getLatestFieldReport()  — used internally after creation
// =============================================================================

async function getLatestFieldReport(complaintId: string) {
  return db.fieldReport.findFirstOrThrow({
    where:   { complaintId },
    orderBy: { submittedAt: 'desc' },
    select:  FIELD_REPORT_SELECT,
  })
}


// =============================================================================
// assertNoOpenFollowUps()
//
// Called from complaints.service.updateComplaintStatus before allowing a
// RESOLVED transition. Throws if any follow-up for this complaint is still open.
// =============================================================================

export async function assertNoOpenFollowUps(complaintId: string, complaintNumber: string) {
  const open = await db.followUp.findFirst({
    where: {
      parentComplaintId: complaintId,
      completedAt:       null,
    },
    select: { id: true, dueDate: true },
  })

  if (open) {
    throw new FieldReportError(422, 'OPEN_FOLLOW_UP',
      `Cannot resolve ${complaintNumber}: a required follow-up visit is pending ` +
      `(due ${open.dueDate.toISOString().split('T')[0]}). ` +
      `Submit a follow-up field report first.`,
      { followUpId: open.id, dueDate: open.dueDate },
    )
  }
}


// =============================================================================
// markFollowUpsCompleted()
//
// Called from complaints.service when a complaint is successfully resolved.
// Closes any open follow-ups (there should be at most one, but updateMany
// handles edge cases safely).
// =============================================================================

export async function markFollowUpsCompleted(
  tx:          TxClient,
  complaintId: string,
) {
  await tx.followUp.updateMany({
    where: { parentComplaintId: complaintId, completedAt: null },
    data:  { completedAt: new Date() },
  })
}
