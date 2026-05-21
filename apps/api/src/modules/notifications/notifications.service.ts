// =============================================================================
// Notifications Service
//
// createNotification()       — insert a new notification row
// getUserNotifications()     — return all notifications for a user (latest first)
// markNotificationRead()     — flip is_read on a single row (with ownership guard)
// =============================================================================

import { db } from '../../lib/prisma'

const NOTIFICATION_SELECT = {
  id:          true,
  title:       true,
  message:     true,
  type:        true,
  isRead:      true,
  complaintId: true,
  createdAt:   true,
} as const

// ── createNotification ────────────────────────────────────────────────────────
// Fire-and-forget safe: callers can `void createNotification(...).catch(() => {})`
// to avoid failing the parent operation if the notification insert fails.

export async function createNotification({
  userId,
  title,
  message,
  type,
  complaintId,
}: {
  userId:       string
  title:        string
  message:      string
  type:         string
  complaintId?: string | null
}) {
  await db.notification.create({
    data: { userId, title, message, type, complaintId: complaintId ?? null },
  })
}

// ── notifySupervisors ─────────────────────────────────────────────────────────
// Fan-out: creates one notification row per active SUPERVISOR.
// Fire-and-forget safe — same pattern as createNotification().
// Uses a single query to fetch supervisor IDs then parallel inserts.

export async function notifySupervisors({
  title,
  message,
  type,
  complaintId,
}: {
  title:        string
  message:      string
  type:         string
  complaintId?: string | null
}): Promise<void> {
  const supervisors = await db.user.findMany({
    where:  { role: 'SUPERVISOR', isActive: true },
    select: { id: true },
  })
  if (supervisors.length === 0) return
  await Promise.all(
    supervisors.map(s =>
      db.notification.create({
        data: {
          userId:      s.id,
          title,
          message,
          type,
          complaintId: complaintId ?? null,
        },
      })
    )
  )
}

// ── getUserNotifications ──────────────────────────────────────────────────────

export async function getUserNotifications(userId: string) {
  return db.notification.findMany({
    where:   { userId },
    orderBy: { createdAt: 'desc' },
    take:    50,
    select:  NOTIFICATION_SELECT,
  })
}

// ── markNotificationRead ──────────────────────────────────────────────────────
// Returns null when the notification does not belong to userId (ownership guard).

export async function markNotificationRead(id: string, userId: string) {
  // Only update rows owned by the requesting user — prevents cross-user reads
  const result = await db.notification.updateMany({
    where: { id, userId },
    data:  { isRead: true },
  })

  if (result.count === 0) return null

  return db.notification.findUnique({
    where:  { id },
    select: NOTIFICATION_SELECT,
  })
}
