import { FastifyRequest, FastifyReply } from 'fastify'

// authorize(...permissions) — passes if the user holds ANY of the given permissions (OR logic)
export function authorize(...permissions: string[]) {
  return async function (req: FastifyRequest, reply: FastifyReply) {
    const userPerms = req.user?.permissions ?? []
    const hasAny = permissions.some((p) => userPerms.includes(p))
    if (!hasAny) {
      return reply.code(403).send({
        success: false,
        error: {
          code:    'INSUFFICIENT_PERMISSIONS',
          message: 'Action not permitted for your role',
        },
      })
    }
  }
}
