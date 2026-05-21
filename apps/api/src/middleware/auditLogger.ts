// =============================================================================
// Audit Logger Utility — apps/api/src/middleware/auditLogger.ts
//
// A plain async function (not Fastify middleware) that route handlers call
// directly after a successful mutation. This is simpler and more reliable
// than a request-scoped onSend hook.
//
// USAGE IN A ROUTE HANDLER:
//
//   const complaint = await db.complaint.create({ ... })
//
//   void writeAuditLog({          // ← fire-and-forget; never await
//     req,
//     entityType:  'complaint',
//     entityId:    complaint.id,
//     entityLabel: complaint.complaintNumber,
//     action:      'created',
//     newValues:   { status: 'NEW', severity: complaint.severity },
//   })
//
//   return reply.code(201).send({ success: true, data: complaint })
//
// WHY FIRE-AND-FORGET?
//   Audit log writes must never block or fail the API response. If the audit
//   table is slow or temporarily unreachable, the user's action still succeeds.
//   The error is logged server-side for ops to investigate.
//
// WHY NOT MIDDLEWARE?
//   Fastify's reply object has no .addHook() method (that only exists on the
//   Fastify instance). Writing audit logs from an onSend hook requires
//   global hook registration, which would fire on every request including
//   failed ones. Explicit calls from route handlers are clearer and safer.
// =============================================================================

import type { FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { db } from '../lib/prisma'

// ── Types ─────────────────────────────────────────────────────────────────────

interface AuditParams {
  req:          FastifyRequest          // provides actor identity + request context
  entityType:   string                  // 'complaint' | 'user' | 'district' | ...
  entityId:     string                  // UUID of the record that was changed
  entityLabel?: string                  // human-readable ID e.g. 'CMP-2026-0001'
  action:       string                  // 'created' | 'status_changed' | 'assigned' | 'login' | ...
  oldValues?:   Record<string, unknown> // state before the change (null for creates)
  newValues?:   Record<string, unknown> // state after the change (null for deletes)
}

// ── Main utility ──────────────────────────────────────────────────────────────

export function writeAuditLog(params: AuditParams): void {
  // Fire-and-forget: do not await — the caller's response must not be delayed
  db.auditLog
    .create({
      data: {
        entityType:  params.entityType,
        entityId:    params.entityId,
        entityLabel: params.entityLabel ?? null,
        action:      params.action,

        // Actor snapshot — denormalized from the JWT payload at write time.
        // These values remain historically accurate even if the user is later
        // renamed, deactivated, or deleted.
        actorId:    params.req.user.sub,
        actorName:  params.req.user.fullName,
        actorRole:  params.req.user.role,
        actorEmail: params.req.user.email,

        // Change payload — JSONB nullable fields use Prisma.DbNull (not JS null)
        // Prisma.DbNull → stores SQL NULL in the JSONB column
        // Prisma.InputJsonValue → stores the actual JSON object
        oldValues: params.oldValues
          ? (params.oldValues as Prisma.InputJsonValue)
          : Prisma.DbNull,
        newValues: params.newValues
          ? (params.newValues as Prisma.InputJsonValue)
          : Prisma.DbNull,

        // Request context
        ipAddress: params.req.ip             ?? null,
        userAgent: params.req.headers['user-agent'] ?? null,
        requestId: params.req.id             ?? null,

        // prevHash and recordHash are set by DB trigger fn_audit_log_hash_chain.
        // Never provide them here.
      },
    })
    .catch((err: unknown) => {
      // Log but never throw — audit failure must not break the API response
      params.req.log.error(
        { err, entityType: params.entityType, entityId: params.entityId, action: params.action },
        '[audit] write failed',
      )
    })
}

// ── Legacy auditMeta type — kept for future use ───────────────────────────────
// If a global onSend-based approach is preferred later, routes can set this
// on the request and a server-level hook can pick it up.
declare module 'fastify' {
  interface FastifyRequest {
    auditMeta?: {
      entityType:  string
      entityId:    string
      entityLabel?: string
      action:      string
      oldValues?:  Record<string, unknown> | null
      newValues?:  Record<string, unknown> | null
    }
  }
}
