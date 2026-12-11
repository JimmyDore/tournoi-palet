import { describe, expect, it } from 'vitest'
import { adminView, describeEvent, initialState, isBallot, publicView, replay, type Command } from './index.ts'
import { createEdition, run } from './testing.ts'

const register = (player1: string, player2: string): Command => ({ type: 'registerTeam', team: { player1, player2 } })
const costume = (teamId: string, name: string): Command => ({ type: 'setCostume', teamId, costume: name })
const vote = (voterId: string, teamId: string): Command => ({ type: 'castCostumeVote', voterId, teamId })
const OPEN: Command = { type: 'openCostumeVote' }
const CLOSE: Command = { type: 'closeCostumeVote' }
const REVEAL: Command = { type: 'revealCostumeVote' }

/** Un jeton de navigateur valide. */
const voter = (n: number) => `navigateur-${String(n).padStart(6, '0')}`

/** Quatre équipes inscrites (t1 à t4), une en liste d'attente (t5) ; t1 « Schtroumpfs », t2 « Astérix », t3 « Zorro ». */
function edition() {
  return run([
    createEdition({ maxTeams: 4 }),
    register('A1', 'A2'),
    register('B1', 'B2'),
    register('C1', 'C2'),
    register('D1', 'D2'),
    register('E1', 'E2'),
    costume('t1', 'Les Schtroumpfs'),
    costume('t2', 'Astérix et Obélix'),
    costume('t3', 'Zorro'),
  ])
}

describe('vote du meilleur déguisement', () => {
  it('liste les équipes déguisées par ordre alphabétique du déguisement', () => {
    const t = edition()
    expect(publicView(t.state).costumeVote.candidates.map((c) => [c.costume, c.team.name])).toEqual([
      ['Astérix et Obélix', 'B1 & B2'],
      ['Les Schtroumpfs', 'A1 & A2'],
      ['Zorro', 'C1 & C2'],
    ])
    expect(adminView(t.state).teams.map((x) => x.costume)).toEqual(['Les Schtroumpfs', 'Astérix et Obélix', 'Zorro', '', ''])
  })

  it('nettoie le nom, refuse un nom trop long et une équipe en liste d’attente', () => {
    const t = edition()
    t.apply(costume('t4', '  Les   Daltons '))
    expect(adminView(t.state).teams[3].costume).toBe('Les Daltons')
    expect(t.refusal(costume('t4', 'x'.repeat(61)))).toMatch(/trop long/)
    expect(t.refusal(costume('t5', 'Batman'))).toMatch(/liste d’attente/)
    expect(t.refusal(costume('t9', 'Batman'))).toMatch(/pas inscrite/)
  })

  it('n’accepte les votes que pendant l’ouverture', () => {
    const t = edition()
    expect(t.refusal(vote(voter(1), 't1'))).toMatch(/fermé/)
    t.apply(OPEN).apply(vote(voter(1), 't1'))
    t.apply(CLOSE)
    expect(t.refusal(vote(voter(2), 't1'))).toMatch(/fermé/)
  })

  it('refuse d’ouvrir sans équipe déguisée', () => {
    const t = run([createEdition(), register('A1', 'A2')])
    expect(t.refusal(OPEN)).toMatch(/Aucune équipe déguisée/)
  })

  it('compte un vote par navigateur, et le dernier choix remplace le précédent', () => {
    const t = edition().apply(OPEN)
    t.apply(vote(voter(1), 't1')).apply(vote(voter(2), 't1')).apply(vote(voter(3), 't2'))
    t.apply(vote(voter(1), 't2'))
    const { results, voters } = adminView(t.state).costumeVote
    expect(voters).toBe(3)
    expect(results.map((r) => [r.costume, r.votes, r.rank])).toEqual([
      ['Astérix et Obélix', 2, 1],
      ['Les Schtroumpfs', 1, 2],
      ['Zorro', 0, 3],
    ])
    // Revoter pour le même choix ne produit rien.
    const before = t.events.length
    t.apply(vote(voter(1), 't2'))
    expect(t.events.length).toBe(before)
  })

  it('refuse un jeton illisible et une équipe non candidate', () => {
    const t = edition().apply(OPEN)
    expect(t.refusal(vote('court', 't1'))).toMatch(/illisible/)
    expect(t.refusal(vote(voter(1), 't4'))).toMatch(/pas dans la liste/)
  })

  it('ne montre aucun compteur au public avant la révélation', () => {
    const t = edition().apply(OPEN).apply(vote(voter(1), 't3')).apply(CLOSE)
    const pub = publicView(t.state).costumeVote
    expect(pub.status).toBe('closed')
    expect(pub.podium).toEqual([])
    expect(JSON.stringify(publicView(t.state))).not.toContain(voter(1))
    t.apply(REVEAL)
    expect(publicView(t.state).costumeVote.podium.map((r) => [r.costume, r.votes, r.rank])).toEqual([['Zorro', 1, 1]])
  })

  it('garde les ex-aequo au même rang sur le podium', () => {
    const t = edition().apply(OPEN)
    t.apply(vote(voter(1), 't1')).apply(vote(voter(2), 't2')).apply(vote(voter(3), 't3')).apply(vote(voter(4), 't3'))
    t.apply(CLOSE).apply(REVEAL)
    expect(publicView(t.state).costumeVote.podium.map((r) => [r.costume, r.rank])).toEqual([
      ['Zorro', 1],
      ['Astérix et Obélix', 2],
      ['Les Schtroumpfs', 2],
    ])
  })

  it('se rouvre en gardant les votes ; la révélation exige un vote fermé puis fige tout', () => {
    const t = edition().apply(OPEN).apply(vote(voter(1), 't1'))
    expect(t.refusal(REVEAL)).toMatch(/Fermez d’abord/)
    t.apply(CLOSE).apply(OPEN).apply(vote(voter(2), 't1'))
    expect(adminView(t.state).costumeVote.voters).toBe(2)
    t.apply(CLOSE).apply(REVEAL)
    expect(t.refusal(OPEN)).toMatch(/figé/)
    expect(t.refusal(costume('t1', 'Autre'))).toMatch(/figé/)
  })

  it('renommer garde les votes, retirer le nom les fait perdre', () => {
    const t = edition().apply(OPEN).apply(vote(voter(1), 't1')).apply(vote(voter(2), 't2'))
    t.apply(costume('t1', 'Les Schtroumpfs bleus'))
    expect(adminView(t.state).costumeVote.results.find((r) => r.team.id === 't1')!.votes).toBe(1)
    t.apply(costume('t1', ''))
    expect(publicView(t.state).costumeVote.candidates.map((c) => c.team.id)).toEqual(['t2', 't3'])
    expect(adminView(t.state).costumeVote.voters).toBe(1)
    // Redéguisée, elle repart de zéro.
    t.apply(costume('t1', 'Les Schtroumpfs'))
    expect(adminView(t.state).costumeVote.results.find((r) => r.team.id === 't1')!.votes).toBe(0)
  })

  it('refuse de retirer la dernière équipe déguisée pendant le vote', () => {
    const t = run([createEdition(), register('A1', 'A2'), costume('t1', 'Zorro'), OPEN])
    expect(t.refusal(costume('t1', ''))).toMatch(/dernière équipe/)
  })

  it('se rejoue à l’identique, et les votes ne vont pas au journal', () => {
    const t = edition().apply(OPEN).apply(vote(voter(1), 't1')).apply(CLOSE)
    expect(replay(t.events)).toEqual(t.state)
    expect(t.events.filter(isBallot).map((e) => e.type)).toEqual(['costumeVoteCast'])
    let state = initialState()
    const labels = t.events.map((event) => {
      const next = replay([event], state)
      const { label } = describeEvent(state, next, event)
      state = next
      return label
    })
    expect(labels).toContain('Déguisement de « A1 & A2 »')
    expect(labels).toContain('Vote des déguisements ouvert')
    expect(labels).toContain('Vote des déguisements fermé (1 vote)')
  })
})
