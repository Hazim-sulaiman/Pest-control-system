// =============================================================================
// Workers Service
// =============================================================================

import { db } from '../../lib/prisma'

const WORKER_SELECT = { id: true, fullName: true } as const

export async function listWorkers() {
  return db.worker.findMany({
    select:  WORKER_SELECT,
    orderBy: { fullName: 'asc' },
  })
}

// Case-insensitive find-or-create — safe against "Nurul Ain" vs "nurul ain".
// Returns the existing record if one already exists under any casing.
export async function findOrCreateWorkerByName(rawName: string) {
  const normalized = rawName.trim()

  const existing = await db.worker.findFirst({
    where:  { fullName: { equals: normalized, mode: 'insensitive' } },
    select: WORKER_SELECT,
  })
  if (existing) return existing

  return db.worker.create({
    data:   { fullName: normalized },
    select: WORKER_SELECT,
  })
}

// Public create — idempotent. Delegates to findOrCreateWorkerByName so callers
// never receive a 409; they always get back a valid { id, fullName } object.
export async function createWorker(fullName: string) {
  const trimmed = fullName.trim()
  if (!trimmed) throw new Error('Worker name is required')
  return findOrCreateWorkerByName(trimmed)
}
