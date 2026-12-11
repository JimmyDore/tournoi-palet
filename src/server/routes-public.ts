import type { FastifyInstance } from 'fastify'
import { currentEdition, palmares, publicView, type CastCostumeVote } from '../engine/index.ts'
import { NOT_FOUND, publiclyVisible, type ServerContext } from './context.ts'

/**
 * Lecture publique : uniquement des `publicView`, jamais d'édition de test sans son jeton.
 * Seule écriture publique : le vote du meilleur déguisement.
 */
export function registerPublicRoutes(app: FastifyInstance, ctx: ServerContext): void {
  const { store } = ctx
  app.get('/api/public/current', async (_req, reply) => {
    const current = currentEdition(store.list())
    const state = current && store.get(current.id)
    return state ? publicView(state) : reply.code(404).send(NOT_FOUND)
  })

  /** Palmarès : éditions terminées, la plus récente en tête, jamais une édition de test (jeton ou pas). */
  app.get('/api/public/editions', async () => palmares(store.list()).map(({ id, name, date, winner }) => ({ id, name, date, winner })))

  app.get<{ Params: { id: string }; Querystring: { k?: string } }>('/api/public/editions/:id', async (req, reply) => {
    const state = store.get(req.params.id)
    return publiclyVisible(state, req.query.k) ? publicView(state) : reply.code(404).send(NOT_FOUND)
  })

  /**
   * Vote d'un navigateur (`voterId` : son jeton aléatoire). La commande est
   * construite ici : le public ne peut envoyer rien d'autre qu'un vote.
   */
  app.post<{ Params: { id: string }; Querystring: { k?: string }; Body: { voterId?: unknown; teamId?: unknown } }>(
    '/api/public/editions/:id/costume-vote',
    async (req, reply) => {
      if (!publiclyVisible(store.get(req.params.id), req.query.k)) return reply.code(404).send(NOT_FOUND)
      const { voterId, teamId } = req.body ?? {}
      if (typeof voterId !== 'string' || typeof teamId !== 'string') return reply.code(400).send({ ok: false, reason: 'Vote illisible.' })
      const command: CastCostumeVote = { type: 'castCostumeVote', voterId, teamId }
      const result = ctx.execute(req.params.id, command)
      if (!result.ok) return reply.code(result.notFound ? 404 : 400).send({ ok: false, reason: result.reason })
      return { ok: true }
    },
  )
}
