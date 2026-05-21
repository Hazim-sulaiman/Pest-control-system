import Fastify from 'fastify'
import cors from '@fastify/cors'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import { authRoutes } from './modules/auth/auth.routes'
import { refRoutes } from './modules/ref/ref.routes'
import { complaintsRoutes } from './modules/complaints/complaints.routes'
import { scheduleRoutes } from './modules/scheduling/schedule.routes'
import { usersRoutes } from './modules/users/users.routes'
import { reportsRoutes } from './modules/reports/reports.routes'
import { auditRoutes } from './modules/audit/audit.routes'
import { workersRoutes }        from './modules/workers/workers.routes'
import { notificationsRoutes }  from './modules/notifications/notifications.routes'
import { disconnectDb } from './lib/prisma'

// ── Startup guard — fail immediately if required secrets are missing ─────────
// Never fall back to 'change-me' in any environment. If this throws, the
// deployment is misconfigured and should not start.
if (!process.env.JWT_SECRET) {
  console.error('[fatal] JWT_SECRET environment variable is required but not set.')
  process.exit(1)
}

const PORT = Number(process.env.PORT ?? 3000)
const HOST = process.env.HOST ?? '0.0.0.0'

async function buildServer() {
  const app = Fastify({ logger: { level: 'info' } })

  // ── Plugins ──────────────────────────────────────────────────────────────
  await app.register(cors, {
    origin:      process.env.WEB_URL ?? 'http://localhost:5173',
    credentials: true,
  })
  await app.register(cookie, {
    secret: process.env.JWT_SECRET,
  })
  await app.register(rateLimit, {
    max:        100,
    timeWindow: '1 minute',
  })

  // ── Graceful shutdown — close Prisma connection pool on server stop ───────
  app.addHook('onClose', async () => {
    await disconnectDb()
  })

  // ── Health check ─────────────────────────────────────────────────────────
  app.get('/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }))

  // ── Routes ───────────────────────────────────────────────────────────────
  await app.register(authRoutes,       { prefix: '/api/auth' })
  await app.register(refRoutes,        { prefix: '/api/ref' })
  await app.register(complaintsRoutes, { prefix: '/api/complaints' })
  await app.register(scheduleRoutes,   { prefix: '/api/schedule' })
  await app.register(usersRoutes,      { prefix: '/api/users' })
  await app.register(reportsRoutes,    { prefix: '/api/reports' })
  await app.register(auditRoutes,      { prefix: '/api/audit' })
  await app.register(workersRoutes,        { prefix: '/api/workers' })
  await app.register(notificationsRoutes,  { prefix: '/api/notifications' })

  return app
}

buildServer().then(async (app) => {
  try {
    await app.listen({ port: PORT, host: HOST })
    console.log(`API running at http://localhost:${PORT}`)
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
})
