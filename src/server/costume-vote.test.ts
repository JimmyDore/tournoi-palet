import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.ts'

// Vote du meilleur déguisement : la seule écriture publique du site.

const PASSWORD = 'secret-de-test'
let app: FastifyInstance
let dataDir: string
let base: string
let cookie: string

async function post(url: string, body: unknown, withCookie = true) {
  const res = await fetch(`http://${base}${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(withCookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

async function get(url: string) {
  const res = await fetch(`http://${base}${url}`, { headers: { cookie } })
  return { status: res.status, body: await res.json() }
}

beforeAll(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'tournoi-palet-costume-'))
  app = await buildApp({ dataDir, adminPassword: PASSWORD })
  await app.listen({ host: '127.0.0.1', port: 0 })
  base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`
  const login = await fetch(`http://${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  })
  cookie = login.headers.get('set-cookie')!.split(';')[0]
})

afterAll(async () => {
  await app?.close()
  rmSync(dataDir, { recursive: true, force: true })
})

describe('vote public des déguisements', () => {
  it('accepte un vote sans session, n’accepte que des votes, et les garde hors du journal', async () => {
    const created = await post('/api/admin/editions', { settings: { name: 'Déguisements', date: '2026-12-19', isTest: true } })
    const id = created.body.id as string
    const k = created.body.view.previewToken as string
    const command = (c: object) => post(`/api/admin/editions/${id}/commands`, { command: c })
    await command({ type: 'registerTeam', team: { player1: 'Paul', player2: 'Marie' } })
    await command({ type: 'registerTeam', team: { player1: 'Jean', player2: 'Luc' } })
    await command({ type: 'setCostume', teamId: 't1', costume: 'Zorro' })
    await command({ type: 'openCostumeVote' })

    const vote = (body: object, key = k) =>
      post(`/api/public/editions/${id}/costume-vote${key ? `?k=${key}` : ''}`, body, false)
    const voterId = 'navigateur-abcdef-123456'

    // Édition de test sans son jeton : introuvable.
    expect((await vote({ voterId, teamId: 't1' }, '')).status).toBe(404)
    expect(await vote({ voterId, teamId: 't1' })).toEqual({ status: 200, body: { ok: true } })
    expect((await vote({ voterId, teamId: 't2' })).body.reason).toMatch(/pas dans la liste/)
    expect((await vote({ voterId: 42, teamId: 't1' })).status).toBe(400)
    // Le corps ne peut pas glisser une autre commande.
    expect((await vote({ type: 'revealCostumeVote', voterId, teamId: 't1' })).status).toBe(200)

    const admin = await get(`/api/admin/editions/${id}`)
    expect(admin.body.costumeVote).toMatchObject({ status: 'open', voters: 1 })

    const pub = await get(`/api/public/editions/${id}?k=${k}`)
    expect(pub.body.costumeVote).toEqual({ status: 'open', candidates: [{ team: { id: 't1', name: 'Paul & Marie' }, costume: 'Zorro' }], podium: [] })
    expect(JSON.stringify(pub.body)).not.toContain(voterId)

    const journal = (await get(`/api/admin/editions/${id}/journal`)).body as { type: string }[]
    expect(journal.map((l) => l.type)).toContain('costumeVoteOpened')
    expect(journal.map((l) => l.type)).not.toContain('costumeVoteCast')
  })
})
