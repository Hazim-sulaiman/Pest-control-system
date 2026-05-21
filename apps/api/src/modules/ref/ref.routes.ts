// =============================================================================
// Reference Data Routes — apps/api/src/modules/ref/ref.routes.ts
//
// Read-only endpoints that serve lookup tables needed by the complaint
// creation form: districts, areas (filtered by districtId), and pest types.
//
// All three routes require authentication — this is a staff-only system.
// Responses include a short Cache-Control header since reference data changes
// rarely. The browser/client caches the result for 5 minutes.
//
// ROUTES:
//   GET /api/ref/districts               → all active districts (sorted by name)
//   GET /api/ref/areas?districtId=<uuid> → active areas, optionally filtered
//   GET /api/ref/pest-types              → active pest types (sorted by displayOrder)
// =============================================================================

import { FastifyInstance } from 'fastify'
import { authenticate } from '../../middleware/authenticate'
import { db } from '../../lib/prisma'

export async function refRoutes(app: FastifyInstance) {
  // All ref endpoints require a valid JWT — no additional permission needed.
  // Every role (ADMIN_CLERK through SYSTEM_ADMIN) uses these for dropdown data.
  app.addHook('preHandler', authenticate)


  // ── GET /api/ref/districts ─────────────────────────────────────────────────
  // Returns all active districts ordered alphabetically.
  // Used to populate the district dropdown on the complaint creation form.
  app.get('/districts', async (_req, reply) => {
    const districts = await db.district.findMany({
      where:   { isActive: true },
      select:  { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
    })

    reply.header('Cache-Control', 'private, max-age=300')  // 5 min browser cache
    return { success: true, data: districts }
  })


  // ── GET /api/ref/areas ─────────────────────────────────────────────────────
  // Returns active areas. Accepts an optional ?districtId=<uuid> query param
  // to return only the areas within a specific district (used for cascading
  // district → area dropdowns on the complaint form).
  // If districtId is omitted, returns all active areas across all districts.
  app.get('/areas', async (req, reply) => {
    const query      = req.query as Record<string, string>
    const districtId = query.districtId ?? undefined

    const areas = await db.area.findMany({
      where: {
        isActive: true,
        ...(districtId ? { districtId } : {}),
      },
      select:  { id: true, name: true, districtId: true },
      orderBy: { name: 'asc' },
    })

    reply.header('Cache-Control', 'private, max-age=300')
    return { success: true, data: areas }
  })


  // ── GET /api/ref/pest-types ────────────────────────────────────────────────
  // Returns active pest types ordered by displayOrder then name.
  app.get('/pest-types', async (_req, reply) => {
    const pestTypes = await db.pestType.findMany({
      where:   { isActive: true },
      select:  {
        id:           true,
        name:         true,
        nameAr:       true,
        followUpDays: true,
        description:  true,
      },
      orderBy: [
        { displayOrder: 'asc' },
        { name:         'asc' },
      ],
    })

    reply.header('Cache-Control', 'private, max-age=300')
    return { success: true, data: pestTypes }
  })


  // ── GET /api/ref/units ────────────────────────────────────────────────────
  // Returns all active operational units ordered alphabetically.
  // Used to populate the unit dropdown on the complaint creation form.
  app.get('/units', async (_req, reply) => {
    const units = await db.unit.findMany({
      where:   { isActive: true },
      select:  { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
    })

    reply.header('Cache-Control', 'private, max-age=300')
    return { success: true, data: units }
  })


  // ── GET /api/ref/inspectors ───────────────────────────────────────────────
  // Returns all active users with INSPECTOR role.
  // Used to populate inspector pickers on the Field Operations board.
  app.get('/inspectors', async (_req, reply) => {
    const inspectors = await db.user.findMany({
      where:   { role: 'INSPECTOR', isActive: true },
      select:  { id: true, fullName: true, fullNameAr: true, email: true },
      orderBy: { fullName: 'asc' },
    })

    reply.header('Cache-Control', 'private, max-age=60')  // 1 min — staff list changes more often
    return { success: true, data: inspectors }
  })


  // ── GET /api/ref/equipment-materials ─────────────────────────────────────
  // Returns all equipment/material options for the field report form.
  // Phase 5 — additive endpoint; existing clients simply ignore it.
  app.get('/equipment-materials', async (_req, reply) => {
    const items = await db.equipmentMaterial.findMany({
      select:  { id: true, name: true },
      orderBy: { displayOrder: 'asc' },
    })

    reply.header('Cache-Control', 'private, max-age=3600')  // 1 hour — changes rarely
    return { success: true, data: items }
  })


  // ── GET /api/ref/complaint-categories ────────────────────────────────────
  // Returns active complaint categories ordered by displayOrder then name.
  // Used to populate the category dropdown on the complaint creation form.
  app.get('/complaint-categories', async (_req, reply) => {
    const categories = await db.complaintCategory.findMany({
      where:   { isActive: true },
      select:  { id: true, name: true, nameAr: true, description: true },
      orderBy: [
        { displayOrder: 'asc' },
        { name:         'asc' },
      ],
    })

    reply.header('Cache-Control', 'private, max-age=300')
    return { success: true, data: categories }
  })
}
