// =============================================================================
// Prisma Singleton — apps/api/src/lib/prisma.ts
//
// WHY A DRIVER ADAPTER?
// ---------------------
// Prisma 5.x's native PostgreSQL binary (darwin-arm64) cannot negotiate
// connections with PostgreSQL 16 via Docker on Node.js 25. This is a known
// incompatibility (Prisma P1010).
//
// The fix: use the @prisma/adapter-pg driver adapter, which replaces Prisma's
// native binary with the pure-JavaScript `pg` (node-postgres) library.
// `pg` handles all PostgreSQL protocol negotiation correctly on any Node version.
//
// This requires `previewFeatures = ["driverAdapters"]` in schema.prisma.
//
// SINGLETON PATTERN:
// ------------------
// One PrismaClient instance is shared across the entire process.
// The `globalThis` trick prevents hot-reload (tsx watch) from creating
// a new pool on every file change during development.
//
// SESSION VARIABLE PATTERN:
// -------------------------
// PostgreSQL session variables are used to tell DB triggers who is acting.
// Call setAuditContext(tx, userId) inside a $transaction before any write
// that triggers audit_log or complaint_status_history insertion.
// =============================================================================

import { Pool }          from 'pg'
import { PrismaPg }      from '@prisma/adapter-pg'
import { PrismaClient }  from '@prisma/client'

// ── Type augmentation ─────────────────────────────────────────────────────────
declare global {
  // eslint-disable-next-line no-var
  var __prisma__: PrismaClient | undefined
}

// ── Build the client ──────────────────────────────────────────────────────────

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL!

  // pg Pool — manages the actual TCP connections to PostgreSQL.
  // PrismaClient delegates all queries through this pool.
  const pool = new Pool({ connectionString })

  // PrismaPg adapter — bridges Prisma's query engine to the pg pool.
  const adapter = new PrismaPg(pool)

  return new PrismaClient({
    adapter,
    log:
      process.env.NODE_ENV === 'development'
        ? [
            { level: 'warn',  emit: 'stdout' },
            { level: 'error', emit: 'stdout' },
          ]
        : [
            { level: 'warn',  emit: 'stdout' },
            { level: 'error', emit: 'stdout' },
          ],
  })
}

// ── Singleton ─────────────────────────────────────────────────────────────────
export const db: PrismaClient =
  globalThis.__prisma__ ?? (globalThis.__prisma__ = createPrismaClient())


// =============================================================================
// setAuditContext
// =============================================================================
// Sets a PostgreSQL session variable that DB triggers read to identify the
// acting user. Must be called INSIDE a $transaction, before any write that
// the audit or status-history trigger needs to attribute to a user.
//
// Usage:
//   await db.$transaction(async (tx) => {
//     await setAuditContext(tx, req.user.sub)
//     await tx.complaint.update({ ... })   // trigger reads app.current_user_id
//   })
//
// The TRUE flag in set_config makes it LOCAL to the transaction.
// =============================================================================
export async function setAuditContext(
  tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>,
  userId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, TRUE)`
}


// =============================================================================
// Graceful shutdown
// =============================================================================
export async function disconnectDb(): Promise<void> {
  await db.$disconnect()
}
