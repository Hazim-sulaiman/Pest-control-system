// =============================================================================
// Complaints Service — apps/api/src/modules/complaints/complaints.service.ts
//
// Business logic for complaint operations. Route handlers own HTTP concerns;
// this service owns data concerns (transactions, validation, business rules).
//
// Functions:
//   createComplaint()      — atomic 5-step transaction
//   listComplaints()       — filtered, paginated, sorted list
//   getComplaintDetail()   — full detail with history
//   updateComplaintStatus()— validated state machine transition
//   assignComplaint()      — assign inspector, optional scheduling
// =============================================================================

import { db, setAuditContext }    from '../../lib/prisma'
import { Prisma }                 from '@prisma/client'
import type { SeverityLevel,
              ComplaintStatus }   from '@prisma/client'
import {
  assertNoOpenFollowUps,
  markFollowUpsCompleted,
} from '../field-reports/field-reports.service'
import { createNotification,
         notifySupervisors }       from '../notifications/notifications.service'
import type { CreateComplaintBody,
              ListComplaintsQuery,
              UpdateStatusBody,
              AssignComplaintBody,
              ApproveComplaintBody,
              CloseComplaintBody,
              PostponeComplaintBody,
              CancelComplaintBody } from './complaints.schema'

// =============================================================================
// findOrCreatePestType()
//
// Used when the submitted pestTypeId is the "Other" placeholder and the caller
// also supplies a customPestName. Performs a case-insensitive exact match
// against both name and name_ar. If found, returns the existing row's id.
// If not found, creates a new pest_type with the capitalised name (used for
// both the English and Arabic columns until it can be translated).
// =============================================================================

async function findOrCreatePestType(
  tx:         Prisma.TransactionClient,
  customName: string,
): Promise<string> {
  const normalized = customName.trim()

  const existing = await tx.pestType.findFirst({
    where: {
      OR: [
        { name:   { equals: normalized, mode: 'insensitive' } },
        { nameAr: { equals: normalized, mode: 'insensitive' } },
      ],
    },
    select: { id: true },
  })

  if (existing) return existing.id

  // Capitalise first letter, lower-case the rest so "ANTS" → "Ants"
  const capitalized =
    normalized.charAt(0).toUpperCase() + normalized.slice(1).toLowerCase()

  const created = await tx.pestType.create({
    data: {
      name:         capitalized,
      nameAr:       capitalized,   // placeholder until manually translated
      followUpDays: 7,
    },
    select: { id: true },
  })

  return created.id
}

// ── Custom error ──────────────────────────────────────────────────────────────

export class ComplaintError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code:       string,
    message:                    string,
    public readonly extra?:     Record<string, unknown>,
  ) {
    super(message)
    this.name = 'ComplaintError'
  }
}

// ── Return types ──────────────────────────────────────────────────────────────

export interface DuplicateWarning {
  id:              string
  complaintNumber: string
  status:          ComplaintStatus
}

export interface CreatedComplaint {
  id:                  string
  complaintNumber:     string
  status:              ComplaintStatus
  severity:            SeverityLevel
  description:         string
  isRepeatInfestation: boolean
  isUrgent:            boolean
  receivedAt:          Date
  createdAt:           Date
  pestType: {
    id:   string
    name: string
  }
  address: {
    id:             string
    streetAddress:  string
    buildingNumber: string | null
    district:       { id: string; name: string }
    area:           { id: string; name: string } | null
  } | null
  complainant: {
    id:          string
    fullName:    string
    phoneNumber: string
  } | null
}

export interface CreateComplaintResult {
  complaint:         CreatedComplaint
  duplicateWarnings: DuplicateWarning[]
}

// ── Constants ─────────────────────────────────────────────────────────────────

const TERMINAL_STATUSES: ComplaintStatus[] = ['CLOSED', 'CANCELLED']

// Mirrors the DB trigger fn_validate_status_transition.
// Checked at service layer first for clear error messages; the DB trigger is
// the authoritative backstop against any bypass.
const VALID_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  NEW:               ['ASSIGNED', 'CANCELLED'],
  ASSIGNED:          ['IN_PROGRESS', 'PENDING_FOLLOW_UP', 'RESOLVED', 'POSTPONED', 'CANCELLED'],
  IN_PROGRESS:       ['PENDING_FOLLOW_UP', 'RESOLVED', 'POSTPONED', 'CANCELLED'],
  PENDING_FOLLOW_UP: ['ASSIGNED', 'RESOLVED', 'CANCELLED'],
  RESOLVED:          ['CLOSED', 'ASSIGNED'],
  CLOSED:            [],
  POSTPONED:         ['ASSIGNED', 'CANCELLED'],
  CANCELLED:         [],
}

// ── Prisma select fragments ───────────────────────────────────────────────────
// Defined once, reused in list + detail to avoid drift.

const ADDRESS_SELECT = {
  id:             true,
  streetAddress:  true,
  buildingNumber: true,
  gpsLatitude:    true,
  gpsLongitude:   true,
  locationNotes:  true,
  district: { select: { id: true, name: true, code: true } },
  area:     { select: { id: true, name: true } },
} satisfies Prisma.AddressSelect

const LIST_SELECT = {
  id:                  true,
  complaintNumber:     true,
  status:              true,
  severity:            true,
  description:         true,
  isRepeatInfestation: true,
  isUrgent:            true,
  receivedAt:          true,
  createdAt:           true,
  updatedAt:           true,
  // Operational fields (Phase 4/4B)
  unitNumber:   true,
  unitLocation: true,
  reporterName: true,
  actionDate:   true,
  actionNotes:  true,
  pestType:       { select: { id: true, name: true, nameAr: true } },
  address:        { select: ADDRESS_SELECT },
  complainant:    { select: { id: true, fullName: true, phoneNumber: true } },
  unit:           { select: { id: true, name: true, code: true } },
  category:       { select: { id: true, name: true, nameAr: true } },
  createdByUser:  { select: { id: true, fullName: true, fullNameAr: true } },
  assignedToUser: { select: { id: true, fullName: true, fullNameAr: true } },
  receivedByUser: { select: { id: true, fullName: true, fullNameAr: true } },
  // Latest field report — for work period display in list view
  fieldReports: {
    orderBy: { submittedAt: 'desc' },
    take:    1,
    select:  { workPeriod: true },
  },
} satisfies Prisma.ComplaintSelect

// MY_TASKS_SELECT — list-level fields + scheduledDate, used by getMyTasks()
const MY_TASKS_SELECT = {
  ...LIST_SELECT,
  scheduledDate: true,
} satisfies Prisma.ComplaintSelect

const DETAIL_SELECT = {
  ...LIST_SELECT,
  closureNotes:    true,
  scheduledDate:   true,
  scheduledTimeWindow: true,
  assignedAt:      true,
  resolvedAt:      true,
  closedAt:        true,
  cancelledAt:     true,
  cancelReason:    true,
  postponedAt:     true,
  postponedReason: true,
  assignedByUser:    { select: { id: true, fullName: true, fullNameAr: true } },
  resolvedByUser:    { select: { id: true, fullName: true, fullNameAr: true } },
  closedByUser:      { select: { id: true, fullName: true, fullNameAr: true } },
  cancelledByUser:   { select: { id: true, fullName: true, fullNameAr: true } },
  // receivedByUser already included via LIST_SELECT spread
  statusHistory: {
    select: {
      id:         true,
      fromStatus: true,
      toStatus:   true,
      changedAt:  true,
      notes:      true,
      metadata:   true,
      changedBy:  { select: { id: true, fullName: true, fullNameAr: true } },
    },
    orderBy: { changedAt: 'desc' },
  },
} satisfies Prisma.ComplaintSelect


// =============================================================================
// getComplaintStats()
// =============================================================================

const ACTIVE_STATUSES: ComplaintStatus[] = [
  'NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_FOLLOW_UP', 'POSTPONED',
]

export interface ComplaintStats {
  byStatus:          Record<string, number>
  totalActive:       number
  overdueCount:      number
  pendingFollowUp:   number
  resolvedToday:     number
  recent:            Array<{
    id:              string
    complaintNumber: string
    status:          ComplaintStatus
    severity:        string
    unitNumber:      string | null
    unitLocation:    string | null
    pestTypeName:    string
    pestTypeNameAr:  string | null
    createdAt:       Date
    assigneeName:    string | null
    assigneeNameAr:  string | null
  }>
}

export async function getComplaintStats(scopedToUserId?: string): Promise<ComplaintStats> {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  // Optional scope filter: when set, restrict all queries to this inspector's assignments
  const scopeWhere = scopedToUserId ? { assignedTo: scopedToUserId } : {}

  // Raw SQL for overdue: Prisma @db.Date fields can't use DateTime comparison operators.
  //
  // MUST match getMyTasks() exactly:
  //   status = 'ASSIGNED'  (not any other active status)
  //   scheduled_date < today  (the inspector's scheduled visit date, not action_date)
  //
  // Previous version used action_date which is a separate operational field and
  // is NULL on most complaints → always returned 0, diverging from My Tasks.
  const overdueRaw = scopedToUserId
    ? await db.$queryRaw<[{ count: bigint }]>`
        SELECT COUNT(*)::bigint AS count
        FROM complaints
        WHERE status = 'ASSIGNED'
          AND scheduled_date IS NOT NULL
          AND scheduled_date < CURRENT_DATE
          AND assigned_to = ${scopedToUserId}::uuid
      `
    : await db.$queryRaw<[{ count: bigint }]>`
        SELECT COUNT(*)::bigint AS count
        FROM complaints
        WHERE status = 'ASSIGNED'
          AND scheduled_date IS NOT NULL
          AND scheduled_date < CURRENT_DATE
      `

  const [grouped, pendingFollowUp, resolvedToday, recent] = await Promise.all([
    db.complaint.groupBy({ by: ['status'], _count: { id: true }, where: scopeWhere }),

    db.complaint.count({ where: { status: 'PENDING_FOLLOW_UP', ...scopeWhere } }),

    db.complaint.count({
      where: { status: 'RESOLVED', resolvedAt: { gte: todayStart }, ...scopeWhere },
    }),

    db.complaint.findMany({
      take:    8,
      orderBy: { createdAt: 'desc' },
      where:   scopeWhere,
      select: {
        id:              true,
        complaintNumber: true,
        status:          true,
        severity:        true,
        unitNumber:      true,
        unitLocation:    true,
        createdAt:       true,
        pestType:        { select: { name: true, nameAr: true } },
        assignedToUser:  { select: { fullName: true, fullNameAr: true } },
      },
    }),
  ])

  const byStatus: Record<string, number> = {}
  let totalActive = 0
  for (const row of grouped) {
    byStatus[row.status] = row._count.id
    if (ACTIVE_STATUSES.includes(row.status as ComplaintStatus)) {
      totalActive += row._count.id
    }
  }

  const overdueCount = Number(overdueRaw[0]?.count ?? 0)

  return {
    byStatus,
    totalActive,
    overdueCount,
    pendingFollowUp,
    resolvedToday,
    recent: recent.map((r) => ({
      id:              r.id,
      complaintNumber: r.complaintNumber,
      status:          r.status,
      severity:        r.severity,
      unitNumber:      r.unitNumber,
      unitLocation:    r.unitLocation,
      pestTypeName:    r.pestType.name,
      pestTypeNameAr:  r.pestType.nameAr ?? null,
      createdAt:       r.createdAt,
      assigneeName:    r.assignedToUser?.fullName ?? null,
      assigneeNameAr:  r.assignedToUser?.fullNameAr ?? null,
    })),
  }
}


// =============================================================================
// createComplaint()
// =============================================================================

export async function createComplaint(
  input:   CreateComplaintBody,
  actorId: string,
): Promise<CreateComplaintResult> {

  const result = await db.$transaction(async (tx) => {

    // ── Step 1: Audit context ──────────────────────────────────────────────────
    await setAuditContext(tx, actorId)

    // ── Step 1b: Resolve pest type (find-or-create when "Other" + custom name) ─
    // When the caller selected the "Other" placeholder pest type and supplied a
    // customPestName, we find an existing matching pest type (case-insensitive)
    // or create a new one, then use that id for the complaint row.
    const resolvedPestTypeId = input.customPestName
      ? await findOrCreatePestType(tx, input.customPestName)
      : input.pestTypeId

    // ── Step 2: Complainant upsert ─────────────────────────────────────────────
    let complainantId: string | null = null

    if (input.complainant) {
      const existing = await tx.complainant.findFirst({
        where:  { phoneNumber: input.complainant.phoneNumber },
        select: { id: true },
      })

      if (existing) {
        complainantId = existing.id
      } else {
        const created = await tx.complainant.create({
          data: {
            fullName:               input.complainant.fullName,
            phoneNumber:            input.complainant.phoneNumber,
            alternatePhone:         input.complainant.alternatePhone  ?? null,
            email:                  input.complainant.email           ?? null,
            preferredContactMethod: input.complainant.preferredContactMethod,
            notes:                  input.complainant.notes           ?? null,
            // Phase 4C: job title / organisational position (optional)
            position:               input.complainantPosition         ?? null,
          },
          select: { id: true },
        })
        complainantId = created.id
      }
    }

    // ── Step 3: Address upsert (optional since Phase 4B) ──────────────────────
    // Address is no longer collected on the intake form. Still accepted for
    // backward-compatible integrations. When omitted, addressId is null.
    let addressId: string | null = null

    if (input.address) {
      const existingAddress = await tx.address.findFirst({
        where: {
          streetAddress:  input.address.streetAddress,
          districtId:     input.address.districtId,
          buildingNumber: input.address.buildingNumber ?? null,
        },
        select: { id: true },
      })

      if (existingAddress) {
        addressId = existingAddress.id
      } else {
        const created = await tx.address.create({
          data: {
            streetAddress:  input.address.streetAddress,
            buildingNumber: input.address.buildingNumber ?? null,
            districtId:     input.address.districtId,
            areaId:         input.address.areaId         ?? null,
            gpsLatitude:    input.address.gpsLatitude    ?? null,
            gpsLongitude:   input.address.gpsLongitude   ?? null,
            locationNotes:  input.address.locationNotes  ?? null,
          },
          select: { id: true },
        })
        addressId = created.id
      }
    }

    // ── Step 4: Duplicate detection ────────────────────────────────────────────
    // Only check by address when address is provided; otherwise skip to avoid
    // false negatives on the new addressless intake flow.
    const duplicateWarnings: DuplicateWarning[] = addressId
      ? await tx.complaint.findMany({
          where: {
            addressId,
            pestTypeId: resolvedPestTypeId,
            status:     { notIn: TERMINAL_STATUSES },
          },
          select: {
            id:              true,
            complaintNumber: true,
            status:          true,
          },
        })
      : []

    // ── Step 5: Create the complaint ───────────────────────────────────────────
    const complaint = await tx.complaint.create({
      data: {
        pestTypeId:   resolvedPestTypeId,
        severity:     input.severity as SeverityLevel,
        description:  input.description,
        complainantId,
        addressId,
        createdBy:    actorId,
        status:       'NEW',
        receivedAt:   input.receivedAt ? new Date(input.receivedAt) : new Date(),
        // Operational fields (Phase 4/4B) — all optional
        unitNumber:   input.unitNumber    ?? null,
        unitLocation: input.unitLocation  ?? null,
        reporterName: input.reporterName  ?? null,
        receivedBy:   input.receivedBy    ?? null,
        actionDate:   input.actionDate    ? new Date(input.actionDate) : null,
        // categoryId not set on new complaints (Phase 4C) — column retains
        // historical data; new rows default to NULL.
        actionNotes:  input.actionNotes   ?? null,
      },
      select: {
        id:                  true,
        complaintNumber:     true,
        status:              true,
        severity:            true,
        description:         true,
        isRepeatInfestation: true,
        isUrgent:            true,
        receivedAt:          true,
        createdAt:           true,
        unitNumber:   true,
        unitLocation: true,
        reporterName: true,
        actionDate:   true,
        actionNotes:  true,
        pestType:    { select: { id: true, name: true } },
        address: {
          select: {
            id:             true,
            streetAddress:  true,
            buildingNumber: true,
            district:       { select: { id: true, name: true } },
            area:           { select: { id: true, name: true } },
          },
        },
        complainant:    { select: { id: true, fullName: true, phoneNumber: true } },
        unit:           { select: { id: true, name: true, code: true } },
        category:       { select: { id: true, name: true } },
        receivedByUser: { select: { id: true, fullName: true } },
      },
    })

    return { complaint, duplicateWarnings }
  })

  // ── Notify all active supervisors (fire-and-forget) ───────────────────────
  void notifySupervisors({
    title:       'New complaint submitted',
    message:     `Complaint ${result.complaint.complaintNumber} has been submitted.`,
    type:        'NEW_COMPLAINT',
    complaintId: result.complaint.id,
  }).catch(() => {/* silently ignore — notification is best-effort */})

  return result
}


// =============================================================================
// listComplaints()
// =============================================================================

export async function listComplaints(params: ListComplaintsQuery) {
  const {
    page, limit, search,
    status, severity, districtId, assignedTo,
    dateFrom, dateTo,
    sortBy, sortDir,
    workPeriod,
  } = params

  // ── Build where clause ─────────────────────────────────────────────────────
  const where: Prisma.ComplaintWhereInput = {
    ...(status?.length   ? { status:   { in: status   as ComplaintStatus[] } } : {}),
    ...(severity?.length ? { severity: { in: severity as SeverityLevel[]   } } : {}),
    ...(districtId       ? { address:  { districtId } } : {}),
    ...(assignedTo       ? { assignedTo } : {}),
    ...((dateFrom || dateTo) ? {
      receivedAt: {
        ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
        ...(dateTo   ? { lte: new Date(dateTo)   } : {}),
      },
    } : {}),
    ...(search ? {
      OR: [
        { complaintNumber: { contains: search, mode: 'insensitive' } },
        { address:         { streetAddress: { contains: search, mode: 'insensitive' } } },
        { complainant:     { fullName:      { contains: search, mode: 'insensitive' } } },
      ],
    } : {}),
    // Filter by work period on any field report belonging to the complaint
    ...(workPeriod ? { fieldReports: { some: { workPeriod } } } : {}),
  }

  // ── Build orderBy ──────────────────────────────────────────────────────────
  const orderBy: Prisma.ComplaintOrderByWithRelationInput =
    sortBy === 'complaintNumber' ? { complaintNumber: sortDir } :
    sortBy === 'status'          ? { status:          sortDir } :
    sortBy === 'severity'        ? { severity:        sortDir } :
                                   { receivedAt:      sortDir }

  // ── Execute count + data in parallel ──────────────────────────────────────
  const [total, complaints] = await Promise.all([
    db.complaint.count({ where }),
    db.complaint.findMany({
      where,
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
      select: LIST_SELECT,
    }),
  ])

  return {
    data: complaints.map(c => ({
      ...c,
      latestWorkPeriod: c.fieldReports[0]?.workPeriod ?? null,
    })),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}


// =============================================================================
// getComplaintDetail()
// =============================================================================

export async function getComplaintDetail(id: string) {
  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: DETAIL_SELECT,
  })

  if (!complaint) {
    throw new ComplaintError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  return complaint
}


// =============================================================================
// updateComplaintStatus()
//
// WHY VALIDATE AT SERVICE LAYER WHEN DB TRIGGER ALSO VALIDATES?
//   The DB trigger raises a PostgreSQL exception that Prisma surfaces as a
//   PrismaClientKnownRequestError with a generic message. Validating first here
//   lets us return a structured 422 with the allowed transitions listed, which
//   the frontend can display directly — no string parsing of DB errors required.
// =============================================================================

export async function updateComplaintStatus(
  id:       string,
  body:     UpdateStatusBody,
  actorId:  string,
) {
  const { status: toStatus, notes } = body

  // ── Find current state ─────────────────────────────────────────────────────
  const current = await db.complaint.findUnique({
    where:  { id },
    select: { id: true, status: true, complaintNumber: true },
  })

  if (!current) {
    throw new ComplaintError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  // ── Validate transition ────────────────────────────────────────────────────
  const allowed = VALID_TRANSITIONS[current.status]

  if (current.status === toStatus) {
    throw new ComplaintError(422, 'NO_CHANGE',
      `Complaint ${current.complaintNumber} is already ${toStatus}`)
  }

  if (!allowed.includes(toStatus)) {
    throw new ComplaintError(422, 'INVALID_TRANSITION',
      `Cannot transition ${current.complaintNumber} from ${current.status} to ${toStatus}. ` +
      `Allowed: ${allowed.length ? allowed.join(', ') : 'none — terminal state'}`,
      { from: current.status, to: toStatus, allowed },
    )
  }

  // ── Follow-up guard: block RESOLVED if an open follow-up exists ───────────
  // assertNoOpenFollowUps throws a FieldReportError (httpStatus 422) if any
  // follow_ups row for this complaint has completedAt = NULL.
  if (toStatus === 'RESOLVED') {
    await assertNoOpenFollowUps(id, current.complaintNumber)
  }

  // ── Perform transition in a transaction ────────────────────────────────────
  // The DB trigger (trg_record_status_history) auto-inserts the history row on
  // UPDATE. We patch notes onto that row while still in the same transaction,
  // then re-fetch full detail so the response reflects the updated notes.
  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    await tx.complaint.update({
      where: { id },
      data:  {
        status: toStatus,
        // Set resolved_at / resolved_by when reaching RESOLVED — required by
        // the complaints_closure_sequence DB constraint before CLOSED can be set.
        ...(toStatus === 'RESOLVED' ? { resolvedAt: new Date(), resolvedBy: actorId } : {}),
      },
    })

    // On RESOLVED: mark any pending follow-ups as completed
    if (toStatus === 'RESOLVED') {
      await markFollowUpsCompleted(tx, id)
    }

    if (notes) {
      await tx.complaintStatusHistory.updateMany({
        where: { complaintId: id, toStatus, notes: null },
        data:  { notes },
      })
    }
  })

  // ── Notify supervisors when a complaint is resolved via status change ──────
  if (toStatus === 'RESOLVED') {
    void notifySupervisors({
      title:       'Complaint resolved',
      message:     `Complaint ${current.complaintNumber} has been resolved.`,
      type:        'COMPLAINT_RESOLVED',
      complaintId: id,
    }).catch(() => {/* silently ignore — notification is best-effort */})
  }

  return getComplaintDetail(id)
}


// =============================================================================
// assignComplaint()
//
// Assigns an inspector to a complaint. If the complaint is currently
// UNDER_REVIEW, it is automatically transitioned to ASSIGNED. If it is
// already ASSIGNED or SCHEDULED, only the assignee (and optional schedule)
// is updated — no status change.
//
// VALIDATED: inspector must exist, be active, and have the INSPECTOR role.
// =============================================================================

export async function assignComplaint(
  id:      string,
  body:    AssignComplaintBody,
  actorId: string,
) {
  const { inspectorId, scheduledDate, scheduledTimeWindow } = body

  // ── Find complaint ─────────────────────────────────────────────────────────
  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: { id: true, status: true, complaintNumber: true },
  })

  if (!complaint) {
    throw new ComplaintError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  // Assignment is only valid from certain statuses
  const ASSIGNABLE_STATUSES: ComplaintStatus[] = ['NEW', 'ASSIGNED', 'POSTPONED']
  if (!ASSIGNABLE_STATUSES.includes(complaint.status)) {
    throw new ComplaintError(422, 'UNASSIGNABLE',
      `Cannot assign ${complaint.complaintNumber} in status ${complaint.status}. ` +
      `Complaint must be in: ${ASSIGNABLE_STATUSES.join(', ')}`)
  }

  // ── Validate inspector ─────────────────────────────────────────────────────
  const inspector = await db.user.findUnique({
    where:  { id: inspectorId },
    select: { id: true, fullName: true, role: true, isActive: true },
  })

  if (!inspector) {
    throw new ComplaintError(404, 'INSPECTOR_NOT_FOUND', `User ${inspectorId} not found`)
  }

  if (inspector.role !== 'INSPECTOR') {
    throw new ComplaintError(422, 'WRONG_ROLE',
      `${inspector.fullName} has role ${inspector.role} — only INSPECTOR can be assigned`)
  }

  if (!inspector.isActive) {
    throw new ComplaintError(422, 'INSPECTOR_INACTIVE',
      `${inspector.fullName} is deactivated and cannot be assigned new complaints`)
  }

  // ── Perform assignment in a transaction ────────────────────────────────────
  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    // NEW and POSTPONED → ASSIGNED transition recorded by DB trigger
    const shouldTransition = complaint.status === 'NEW' || complaint.status === 'POSTPONED'

    await tx.complaint.update({
      where: { id },
      data:  {
        assignedTo:  inspectorId,
        assignedBy:  actorId,
        assignedAt:  new Date(),
        ...(scheduledDate ? {
          scheduledDate:       new Date(scheduledDate),
          scheduledTimeWindow: scheduledTimeWindow ?? null,
        } : {}),
        ...(shouldTransition ? { status: 'ASSIGNED' } : {}),
      },
    })
  })

  // ── Notify the assigned inspector (fire-and-forget) ───────────────────────
  // Non-blocking: a notification failure must never roll back the assignment.
  void createNotification({
    userId:      inspectorId,
    title:       'New Assignment',
    message:     `Complaint ${complaint.complaintNumber} has been assigned to you`,
    type:        'ASSIGNMENT',
    complaintId: id,
  }).catch(() => {/* silently ignore — notification is best-effort */})

  return getComplaintDetail(id)
}


// =============================================================================
// approveComplaint()
//
// Supervisor reviews a RESOLVED complaint and either:
//   APPROVED → RESOLVED → CLOSED  (stores notes as closure_notes)
//   RETURNED → RESOLVED → UNDER_REVIEW  (re-enters triage; notes in history)
//
// Permission enforced at route layer (complaints:approve).
// =============================================================================

export async function approveComplaint(
  id:      string,
  body:    ApproveComplaintBody,
  actorId: string,
) {
  const { decision, notes } = body

  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: { id: true, status: true, complaintNumber: true },
  })

  if (!complaint) {
    throw new ComplaintError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  if (complaint.status !== 'RESOLVED') {
    throw new ComplaintError(422, 'WRONG_STATUS',
      `Complaint ${complaint.complaintNumber} must be RESOLVED to approve/return. ` +
      `Current status: ${complaint.status}`)
  }

  const toStatus = decision === 'APPROVED' ? 'CLOSED' : 'ASSIGNED'

  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    await tx.complaint.update({
      where: { id },
      data: {
        status: toStatus,
        ...(decision === 'APPROVED' ? {
          closureNotes: notes ?? null,
          closedAt:     new Date(),
          closedBy:     actorId,
        } : {}),
      },
    })

    // Patch notes into the status history row the trigger just created
    if (notes) {
      await tx.complaintStatusHistory.updateMany({
        where: { complaintId: id, toStatus, notes: null },
        data:  { notes },
      })
    }
  })

  return getComplaintDetail(id)
}


// =============================================================================
// closeComplaint()
//
// Coordinator or Supervisor directly closes a RESOLVED complaint.
// Closure notes are mandatory and stored on the complaint row.
//
// Permission enforced at route layer (complaints:close).
// =============================================================================

export async function closeComplaint(
  id:      string,
  body:    CloseComplaintBody,
  actorId: string,
) {
  const { notes } = body

  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: { id: true, status: true, complaintNumber: true },
  })

  if (!complaint) {
    throw new ComplaintError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  if (complaint.status !== 'RESOLVED') {
    throw new ComplaintError(422, 'WRONG_STATUS',
      `Complaint ${complaint.complaintNumber} must be RESOLVED to close. ` +
      `Current status: ${complaint.status}`)
  }

  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    await tx.complaint.update({
      where: { id },
      data: {
        status:       'CLOSED',
        closureNotes: notes,
        closedAt:     new Date(),
        closedBy:     actorId,
      },
    })

    // Patch notes into the status history row
    await tx.complaintStatusHistory.updateMany({
      where: { complaintId: id, toStatus: 'CLOSED', notes: null },
      data:  { notes },
    })
  })

  return getComplaintDetail(id)
}


// =============================================================================
// postponeComplaint()
//
// Inspector or Coordinator postpones an ASSIGNED or PENDING_FOLLOW_UP complaint.
// Records postponed_at and optional reason. Status → POSTPONED.
//
// Permission enforced at route layer (complaints:postpone).
// =============================================================================

export async function postponeComplaint(
  id:      string,
  body:    PostponeComplaintBody,
  actorId: string,
) {
  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: { id: true, status: true, complaintNumber: true },
  })

  if (!complaint) {
    throw new ComplaintError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  const POSTPONABLE: ComplaintStatus[] = ['ASSIGNED', 'IN_PROGRESS', 'PENDING_FOLLOW_UP']
  if (!POSTPONABLE.includes(complaint.status)) {
    throw new ComplaintError(422, 'WRONG_STATUS',
      `Complaint ${complaint.complaintNumber} must be ASSIGNED, IN_PROGRESS, or PENDING_FOLLOW_UP to postpone. ` +
      `Current status: ${complaint.status}`)
  }

  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    await tx.complaint.update({
      where: { id },
      data: {
        status:          'POSTPONED',
        postponedAt:     new Date(),
        postponedReason: body.reason ?? null,
      },
    })

    if (body.reason) {
      await tx.complaintStatusHistory.updateMany({
        where: { complaintId: id, toStatus: 'POSTPONED', notes: null },
        data:  { notes: body.reason },
      })
    }
  })

  return getComplaintDetail(id)
}


// =============================================================================
// cancelComplaint()
//
// Coordinator or Supervisor cancels a complaint. Reason is mandatory.
// Status → CANCELLED (terminal). Only allowed from non-terminal statuses.
//
// Permission enforced at route layer (complaints:cancel).
// =============================================================================

export async function cancelComplaint(
  id:      string,
  body:    CancelComplaintBody,
  actorId: string,
) {
  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: { id: true, status: true, complaintNumber: true },
  })

  if (!complaint) {
    throw new ComplaintError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  if (TERMINAL_STATUSES.includes(complaint.status)) {
    throw new ComplaintError(422, 'ALREADY_TERMINAL',
      `Complaint ${complaint.complaintNumber} is already in terminal status ${complaint.status} and cannot be cancelled`)
  }

  const allowed = VALID_TRANSITIONS[complaint.status]
  if (!allowed.includes('CANCELLED')) {
    throw new ComplaintError(422, 'INVALID_TRANSITION',
      `Cannot cancel ${complaint.complaintNumber} from status ${complaint.status}`)
  }

  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)

    await tx.complaint.update({
      where: { id },
      data: {
        status:       'CANCELLED',
        cancelledAt:  new Date(),
        cancelledBy:  actorId,
        cancelReason: body.reason,
      },
    })

    await tx.complaintStatusHistory.updateMany({
      where: { complaintId: id, toStatus: 'CANCELLED', notes: null },
      data:  { notes: body.reason },
    })
  })

  return getComplaintDetail(id)
}


// =============================================================================
// getMyTasks()
//
// Returns three buckets of complaints for the inspector task dashboard:
//   overdue   — scheduledDate < today, still ASSIGNED
//   today     — scheduledDate = today, still ASSIGNED
//   followUp  — status = PENDING_FOLLOW_UP (no date filter needed)
//
// Uses MY_TASKS_SELECT (list fields + scheduledDate) — no new DTOs.
// =============================================================================

export async function getMyTasks(inspectorId: string) {
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)

  const startOfTomorrow = new Date(startOfToday)
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1)

  const [overdue, todayTasks, followUp, inProgress] = await Promise.all([
    // Overdue: past scheduled date, still waiting to be visited
    db.complaint.findMany({
      where: {
        assignedTo: inspectorId,
        status:     'ASSIGNED',
        scheduledDate: { lt: startOfToday },
      },
      select:  MY_TASKS_SELECT,
      orderBy: { scheduledDate: 'asc' },   // oldest first
    }),

    // Today: scheduled for today
    db.complaint.findMany({
      where: {
        assignedTo: inspectorId,
        status:     'ASSIGNED',
        scheduledDate: { gte: startOfToday, lt: startOfTomorrow },
      },
      select:  MY_TASKS_SELECT,
      orderBy: { scheduledDate: 'asc' },
    }),

    // Follow-up: inspector must submit a follow-up field report
    db.complaint.findMany({
      where: {
        assignedTo: inspectorId,
        status:     'PENDING_FOLLOW_UP',
      },
      select:  MY_TASKS_SELECT,
      orderBy: { updatedAt: 'desc' },
    }),

    // In Progress: inspector has started the inspection
    db.complaint.findMany({
      where: {
        assignedTo: inspectorId,
        status:     'IN_PROGRESS',
      },
      select:  MY_TASKS_SELECT,
      orderBy: { updatedAt: 'desc' },
    }),
  ])

  return { overdue, today: todayTasks, followUp, inProgress }
}
