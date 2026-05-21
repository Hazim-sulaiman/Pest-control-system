// =============================================================================
// Scheduling Service — apps/api/src/modules/scheduling/scheduling.service.ts
//
// Business logic for the scheduling module:
//   checkConflicts()         — run all conflict rules, return warnings/errors
//   getCalendarView()        — complaints grouped by inspector + date for range
//   getInspectorLoad()       — per-inspector counts for a single day
//   scheduleComplaint()      — set scheduledDate/Window on an ASSIGNED complaint
//   rescheduleComplaint()    — update schedule (complaint must already be scheduled)
//   unscheduleComplaint()    — clear scheduledDate + scheduledTimeWindow
//   createUnavailability()   — mark an inspector unavailable on a date
//   deleteUnavailability()   — remove an unavailability record
// =============================================================================

import { db, setAuditContext } from '../../lib/prisma'
import type { TimeWindow }     from '@prisma/client'
import type {
  ScheduleComplaintBody,
  RescheduleComplaintBody,
  UnscheduleComplaintBody,
  CreateUnavailabilityBody,
  CalendarQuery,
  InspectorLoadQuery,
  ScheduleConflict,
} from './scheduling.schema'

// ── Constants ─────────────────────────────────────────────────────────────────

const DAILY_CAPACITY_SOFT  = 5   // warning threshold
const DAILY_CAPACITY_HARD  = 6   // default hard block
const DAILY_CAPACITY_MAX   = 8   // absolute maximum (privileged override)

// Time windows that physically overlap (FULL_DAY overlaps everything)
function windowsOverlap(a: string | null, b: string | null): boolean {
  if (!a || !b) return false
  if (a === 'FULL_DAY' || b === 'FULL_DAY') return true
  return a === b
}

// ── Custom error ──────────────────────────────────────────────────────────────

export class SchedulingError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code:       string,
    message:                    string,
    public readonly conflicts?: ScheduleConflict[],
  ) {
    super(message)
    this.name = 'SchedulingError'
  }
}

// =============================================================================
// checkConflicts()
//
// Runs all conflict detection rules for scheduling an inspector on a given date
// and time window.  Returns an array of ScheduleConflict objects.
//
// Conflicts with severity='ERROR' block scheduling unless `force` is true.
// Conflicts with severity='WARNING' are returned but do not block.
//
// Parameters:
//   inspectorId       — the inspector being scheduled
//   date              — the proposed visit date (Date object, time ignored)
//   timeWindow        — 'AM' | 'PM' | 'FULL_DAY' | null
//   complaintId       — exclude this complaint from overlap/capacity counts
//                       (used during reschedule so the existing slot is not double-counted)
//   complaintDistrictId — district of the complaint (for district mismatch check)
// =============================================================================

export async function checkConflicts(
  inspectorId:          string,
  date:                 Date,
  timeWindow:           TimeWindow | null,
  complaintId:          string | null,
  complaintDistrictId:  string | null,
): Promise<ScheduleConflict[]> {
  const conflicts: ScheduleConflict[] = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  // ── 1. Past date ─────────────────────────────────────────────────────────
  const proposedDay = new Date(date)
  proposedDay.setHours(0, 0, 0, 0)
  if (proposedDay < today) {
    conflicts.push({
      code:     'PAST_DATE',
      severity: 'ERROR',
      message:  'The scheduled date is in the past.',
    })
  }

  // ── 2. Weekend ────────────────────────────────────────────────────────────
  const dayOfWeek = proposedDay.getDay() // 0=Sun, 6=Sat
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    conflicts.push({
      code:     'WEEKEND',
      severity: 'WARNING',
      message:  'The scheduled date falls on a weekend.',
    })
  }

  // Fetch inspector details + scheduled complaints on that day in parallel
  const [inspector, dayComplaints, unavailability] = await Promise.all([
    db.user.findUnique({
      where:  { id: inspectorId },
      select: { id: true, fullName: true, districtId: true, isActive: true },
    }),
    db.complaint.findMany({
      where: {
        assignedTo:    inspectorId,
        scheduledDate: date,
        status:        { in: ['ASSIGNED', 'PENDING_FOLLOW_UP'] },
        ...(complaintId ? { NOT: { id: complaintId } } : {}),
      },
      select: { id: true, scheduledTimeWindow: true, complaintNumber: true },
    }),
    db.inspectorUnavailability.findFirst({
      where: { inspectorId, unavailableDate: date },
    }),
  ])

  // ── 3. Inspector not found / inactive ─────────────────────────────────────
  if (!inspector || !inspector.isActive) {
    conflicts.push({
      code:     'INSPECTOR_UNAVAILABLE',
      severity: 'ERROR',
      message:  'Inspector is inactive or not found.',
    })
    return conflicts // no point continuing
  }

  // ── 4. Marked unavailable ─────────────────────────────────────────────────
  if (unavailability) {
    conflicts.push({
      code:     'INSPECTOR_LEAVE',
      severity: 'ERROR',
      message:  `Inspector is marked unavailable on this date (${unavailability.reason ?? 'no reason given'}).`,
    })
  }

  // ── 5. Capacity checks ────────────────────────────────────────────────────
  const count = dayComplaints.length
  if (count >= DAILY_CAPACITY_MAX) {
    conflicts.push({
      code:     'CAPACITY_EXCEEDED',
      severity: 'ERROR',
      message:  `Inspector already has ${count} complaints scheduled (absolute maximum is ${DAILY_CAPACITY_MAX}).`,
    })
  } else if (count >= DAILY_CAPACITY_HARD) {
    conflicts.push({
      code:     'CAPACITY_FULL',
      severity: 'ERROR',
      message:  `Inspector already has ${count} complaints scheduled for this day (limit is ${DAILY_CAPACITY_HARD}).`,
    })
  } else if (count >= DAILY_CAPACITY_SOFT) {
    conflicts.push({
      code:     'CAPACITY_HIGH',
      severity: 'WARNING',
      message:  `Inspector already has ${count} complaints scheduled — near daily capacity.`,
    })
  }

  // ── 6. Time window overlap ────────────────────────────────────────────────
  if (timeWindow) {
    const overlapping = dayComplaints.filter(c =>
      windowsOverlap(timeWindow, c.scheduledTimeWindow as string | null)
    )
    if (overlapping.length > 0) {
      conflicts.push({
        code:     'TIME_WINDOW_OVERLAP',
        severity: 'WARNING',
        message:  `Inspector already has ${overlapping.length} complaint(s) in the same time window (${timeWindow}).`,
      })
    }
  }

  // ── 7. District mismatch ──────────────────────────────────────────────────
  if (complaintDistrictId && inspector.districtId && inspector.districtId !== complaintDistrictId) {
    conflicts.push({
      code:     'DISTRICT_MISMATCH',
      severity: 'WARNING',
      message:  'Inspector is assigned to a different district than this complaint.',
    })
  }

  return conflicts
}


// =============================================================================
// getCalendarView()
//
// Returns all scheduled complaints in the date range, grouped by inspector.
// Used by the frontend calendar to render inspector rows.
// =============================================================================

export async function getCalendarView(query: CalendarQuery) {
  const { start, end, inspectorId, districtId } = query

  const startDate = new Date(start)
  const endDate   = new Date(end)

  // Fetch scheduled complaints in range
  const complaints = await db.complaint.findMany({
    where: {
      scheduledDate: { gte: startDate, lte: endDate },
      status:        { in: ['ASSIGNED', 'PENDING_FOLLOW_UP', 'POSTPONED'] },
      ...(inspectorId ? { assignedTo: inspectorId } : {}),
      ...(districtId  ? { address: { districtId } } : {}),
    },
    select: {
      id:                  true,
      complaintNumber:     true,
      status:              true,
      severity:            true,
      scheduledDate:       true,
      scheduledTimeWindow: true,
      isUrgent:            true,
      pestType:    { select: { id: true, name: true } },
      address:     {
        select: {
          streetAddress: true,
          district: { select: { id: true, name: true } },
          area:     { select: { id: true, name: true } },
        },
      },
      assignedToUser: {
        select: { id: true, fullName: true, districtId: true },
      },
    },
    orderBy: [{ scheduledDate: 'asc' }, { scheduledTimeWindow: 'asc' }],
  })

  // Fetch all inspectors (optionally filtered by district)
  const inspectors = await db.user.findMany({
    where: {
      role:     'INSPECTOR',
      isActive: true,
      ...(inspectorId ? { id: inspectorId } : {}),
      ...(districtId  ? { districtId }       : {}),
    },
    select: {
      id:         true,
      fullName:   true,
      employeeId: true,
      districtId: true,
      district:   { select: { id: true, name: true } },
    },
    orderBy: { fullName: 'asc' },
  })

  // Fetch unavailabilities in range for these inspectors
  const inspectorIds = inspectors.map(i => i.id)
  const unavailabilities = await db.inspectorUnavailability.findMany({
    where: {
      inspectorId:     { in: inspectorIds },
      unavailableDate: { gte: startDate, lte: endDate },
    },
    select: { id: true, inspectorId: true, unavailableDate: true, reason: true, notes: true },
  })

  // Build inspector → complaints map
  const complaintsByInspector: Record<string, typeof complaints> = {}
  for (const c of complaints) {
    const iid = c.assignedToUser?.id ?? 'unassigned'
    if (!complaintsByInspector[iid]) complaintsByInspector[iid] = []
    complaintsByInspector[iid].push(c)
  }

  // Build inspector → unavailability map
  const unavailByInspector: Record<string, typeof unavailabilities> = {}
  for (const u of unavailabilities) {
    if (!unavailByInspector[u.inspectorId]) unavailByInspector[u.inspectorId] = []
    unavailByInspector[u.inspectorId].push(u)
  }

  return {
    inspectors: inspectors.map(i => ({
      ...i,
      complaints:      complaintsByInspector[i.id] ?? [],
      unavailabilities: unavailByInspector[i.id] ?? [],
    })),
    // Complaints assigned but not yet scheduled (no scheduledDate)
    unscheduled: await db.complaint.findMany({
      where: {
        status:        { in: ['ASSIGNED', 'PENDING_FOLLOW_UP'] },
        scheduledDate: null,
        ...(inspectorId ? { assignedTo: inspectorId } : {}),
      },
      select: {
        id:              true,
        complaintNumber: true,
        status:          true,
        severity:        true,
        isUrgent:        true,
        assignedAt:      true,
        pestType:        { select: { id: true, name: true } },
        assignedToUser:  { select: { id: true, fullName: true } },
        address:         {
          select: {
            streetAddress: true,
            district: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { assignedAt: 'asc' },
    }),
  }
}


// =============================================================================
// getInspectorLoad()
//
// Returns all inspectors with their scheduled complaint count for a specific date.
// Used by the coordinator to quickly see capacity before scheduling.
// =============================================================================

export async function getInspectorLoad(query: InspectorLoadQuery) {
  const { date, districtId } = query
  const targetDate = new Date(date)

  const inspectors = await db.user.findMany({
    where: {
      role:     'INSPECTOR',
      isActive: true,
      ...(districtId ? { districtId } : {}),
    },
    select: {
      id:         true,
      fullName:   true,
      employeeId: true,
      districtId: true,
      district:   { select: { id: true, name: true } },
    },
    orderBy: { fullName: 'asc' },
  })

  const counts = await db.complaint.groupBy({
    by:    ['assignedTo'],
    where: {
      scheduledDate: targetDate,
      assignedTo:    { in: inspectors.map(i => i.id) },
      status:        { in: ['ASSIGNED', 'PENDING_FOLLOW_UP'] },
    },
    _count: { id: true },
  })

  const countMap: Record<string, number> = {}
  for (const c of counts) {
    if (c.assignedTo) countMap[c.assignedTo] = c._count.id
  }

  const unavailabilities = await db.inspectorUnavailability.findMany({
    where: {
      inspectorId:     { in: inspectors.map(i => i.id) },
      unavailableDate: targetDate,
    },
    select: { inspectorId: true, reason: true },
  })
  const unavailSet = new Set(unavailabilities.map(u => u.inspectorId))

  return inspectors.map(i => ({
    ...i,
    scheduledCount:  countMap[i.id] ?? 0,
    capacitySoft:    DAILY_CAPACITY_SOFT,
    capacityHard:    DAILY_CAPACITY_HARD,
    isUnavailable:   unavailSet.has(i.id),
  }))
}


// =============================================================================
// scheduleComplaint()
//
// Sets scheduledDate and optionally scheduledTimeWindow on a complaint that
// is already ASSIGNED. Runs conflict detection first.
//
// Errors:  complaint not found, complaint not ASSIGNED, ERROR-severity conflicts
//          (unless force=true).
// =============================================================================

export async function scheduleComplaint(
  id:      string,
  body:    ScheduleComplaintBody,
  actorId: string,
) {
  const { scheduledDate, scheduledTimeWindow, force } = body

  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: {
      id:              true,
      complaintNumber: true,
      status:          true,
      assignedTo:      true,
      scheduledDate:   true,
      address: { select: { districtId: true } },
    },
  })

  if (!complaint) {
    throw new SchedulingError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  const SCHEDULABLE = ['ASSIGNED', 'PENDING_FOLLOW_UP', 'POSTPONED']
  if (!SCHEDULABLE.includes(complaint.status)) {
    throw new SchedulingError(422, 'NOT_SCHEDULABLE',
      `Cannot schedule ${complaint.complaintNumber} in status ${complaint.status}`)
  }

  if (!complaint.assignedTo) {
    throw new SchedulingError(422, 'NOT_ASSIGNED',
      `${complaint.complaintNumber} has no inspector assigned. Assign first, then schedule.`)
  }

  const date = new Date(scheduledDate)
  const conflicts = await checkConflicts(
    complaint.assignedTo,
    date,
    (scheduledTimeWindow ?? null) as TimeWindow | null,
    null,
    complaint.address?.districtId ?? null,
  )

  const errors = conflicts.filter(c => c.severity === 'ERROR')
  if (errors.length > 0 && !force) {
    throw new SchedulingError(
      409,
      'SCHEDULING_CONFLICT',
      `Cannot schedule: ${errors.map(e => e.message).join(' ')}`,
      conflicts,
    )
  }

  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)
    await tx.complaint.update({
      where: { id },
      data:  {
        scheduledDate:       date,
        scheduledTimeWindow: (scheduledTimeWindow ?? null) as TimeWindow | null,
      },
    })
  })

  return { complaintId: id, scheduledDate, scheduledTimeWindow, conflicts }
}


// =============================================================================
// rescheduleComplaint()
//
// Updates scheduledDate/Window on a complaint that already has a schedule.
// =============================================================================

export async function rescheduleComplaint(
  id:      string,
  body:    RescheduleComplaintBody,
  actorId: string,
) {
  const { scheduledDate, scheduledTimeWindow, force } = body

  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: {
      id:              true,
      complaintNumber: true,
      status:          true,
      assignedTo:      true,
      scheduledDate:   true,
      address: { select: { districtId: true } },
    },
  })

  if (!complaint) {
    throw new SchedulingError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  if (!complaint.assignedTo) {
    throw new SchedulingError(422, 'NOT_ASSIGNED',
      `${complaint.complaintNumber} has no inspector assigned.`)
  }

  const date = new Date(scheduledDate)
  const conflicts = await checkConflicts(
    complaint.assignedTo,
    date,
    (scheduledTimeWindow ?? null) as TimeWindow | null,
    id,   // exclude self from capacity/overlap counts
    complaint.address?.districtId ?? null,
  )

  const errors = conflicts.filter(c => c.severity === 'ERROR')
  if (errors.length > 0 && !force) {
    throw new SchedulingError(
      409,
      'SCHEDULING_CONFLICT',
      `Cannot reschedule: ${errors.map(e => e.message).join(' ')}`,
      conflicts,
    )
  }

  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)
    await tx.complaint.update({
      where: { id },
      data:  {
        scheduledDate:       date,
        scheduledTimeWindow: (scheduledTimeWindow ?? null) as TimeWindow | null,
      },
    })
  })

  return { complaintId: id, scheduledDate, scheduledTimeWindow, conflicts }
}


// =============================================================================
// unscheduleComplaint()
//
// Clears scheduledDate and scheduledTimeWindow. Complaint must be ASSIGNED.
// =============================================================================

export async function unscheduleComplaint(
  id:      string,
  body:    UnscheduleComplaintBody,
  actorId: string,
) {
  const complaint = await db.complaint.findUnique({
    where:  { id },
    select: { id: true, complaintNumber: true, status: true, scheduledDate: true },
  })

  if (!complaint) {
    throw new SchedulingError(404, 'NOT_FOUND', `Complaint ${id} not found`)
  }

  if (!complaint.scheduledDate) {
    throw new SchedulingError(422, 'NOT_SCHEDULED',
      `${complaint.complaintNumber} does not have a scheduled date.`)
  }

  await db.$transaction(async (tx) => {
    await setAuditContext(tx, actorId)
    await tx.complaint.update({
      where: { id },
      data:  { scheduledDate: null, scheduledTimeWindow: null },
    })
  })

  return { complaintId: id }
}


// =============================================================================
// createUnavailability()
//
// Marks an inspector as unavailable on a specific date.
// =============================================================================

export async function createUnavailability(
  body:    CreateUnavailabilityBody,
  actorId: string,
) {
  const { inspectorId, unavailableDate, reason, notes } = body

  const inspector = await db.user.findUnique({
    where:  { id: inspectorId },
    select: { id: true, fullName: true, role: true, isActive: true },
  })

  if (!inspector || inspector.role !== 'INSPECTOR') {
    throw new SchedulingError(404, 'INSPECTOR_NOT_FOUND',
      `Inspector ${inspectorId} not found or is not an inspector`)
  }

  if (!inspector.isActive) {
    throw new SchedulingError(422, 'INSPECTOR_INACTIVE',
      `${inspector.fullName} is inactive`)
  }

  const date = new Date(unavailableDate)

  const existing = await db.inspectorUnavailability.findFirst({
    where: { inspectorId, unavailableDate: date },
  })

  if (existing) {
    throw new SchedulingError(409, 'ALREADY_EXISTS',
      `${inspector.fullName} is already marked unavailable on ${unavailableDate}`)
  }

  const record = await db.inspectorUnavailability.create({
    data: {
      inspectorId,
      unavailableDate: date,
      reason:    reason ?? null,
      notes:     notes ?? null,
      createdBy: actorId,
    },
    select: {
      id:              true,
      inspectorId:     true,
      unavailableDate: true,
      reason:          true,
      notes:           true,
      createdAt:       true,
    },
  })

  return record
}


// =============================================================================
// deleteUnavailability()
// =============================================================================

export async function deleteUnavailability(id: string, actorId: string) {
  const record = await db.inspectorUnavailability.findUnique({ where: { id } })
  if (!record) {
    throw new SchedulingError(404, 'NOT_FOUND', `Unavailability record ${id} not found`)
  }
  await db.inspectorUnavailability.delete({ where: { id } })
  return { id }
}


// =============================================================================
// listUnavailability()
//
// Returns all unavailability records for a given inspector, optionally
// filtered by a date range. Used by the unavailability management modal.
// =============================================================================

export async function listUnavailability(
  inspectorId: string,
  from?: string,
  to?: string,
) {
  const inspector = await db.user.findUnique({
    where:  { id: inspectorId },
    select: { id: true, fullName: true, role: true },
  })

  if (!inspector || inspector.role !== 'INSPECTOR') {
    throw new SchedulingError(404, 'INSPECTOR_NOT_FOUND', `Inspector ${inspectorId} not found`)
  }

  const fromDate = from ? new Date(from) : new Date()  // default: today
  const toDate   = to   ? new Date(to)   : (() => {
    const d = new Date(); d.setDate(d.getDate() + 90); return d  // default: 90 days out
  })()

  const records = await db.inspectorUnavailability.findMany({
    where: {
      inspectorId,
      unavailableDate: { gte: fromDate, lte: toDate },
    },
    select: {
      id:              true,
      unavailableDate: true,
      reason:          true,
      notes:           true,
      createdAt:       true,
    },
    orderBy: { unavailableDate: 'asc' },
  })

  return { inspector: { id: inspector.id, fullName: inspector.fullName }, records }
}
