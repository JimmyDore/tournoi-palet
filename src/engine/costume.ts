import type { EditionState } from './state.ts'
import { teamName, teamStatuses } from './teams.ts'
import { accept, refuse, type Ctx, type Decision, type TeamRef } from './types.ts'

// Vote du meilleur déguisement (ticket 20). Une équipe est candidate dès
// qu'elle a un nom de déguisement, saisi dans la console. Tout le monde vote
// depuis `/e/:id`, une fois par navigateur (jeton aléatoire du navigateur),
// et peut changer d'avis tant que le vote est ouvert. Les compteurs restent
// dans la console jusqu'à la révélation, qui fige tout.

export const COSTUME_MAX_LENGTH = 60

/** Jeton de navigateur : aléatoire, tiré par le client. */
const VOTER_ID = /^[A-Za-z0-9_-]{16,64}$/

// --- Commandes -------------------------------------------------------------

/** Nom du déguisement d'une équipe ; vide : l'équipe n'est plus candidate. */
export interface SetCostume {
  type: 'setCostume'
  teamId: string
  costume: string
}

export interface OpenCostumeVote {
  type: 'openCostumeVote'
}

export interface CloseCostumeVote {
  type: 'closeCostumeVote'
}

export interface RevealCostumeVote {
  type: 'revealCostumeVote'
}

/** La seule commande publique : un vote (ou un changement d'avis) d'un navigateur. */
export interface CastCostumeVote {
  type: 'castCostumeVote'
  voterId: string
  teamId: string
}

export type CostumeCommand = SetCostume | OpenCostumeVote | CloseCostumeVote | RevealCostumeVote | CastCostumeVote

// --- Événements ------------------------------------------------------------

export interface CostumeSet {
  type: 'costumeSet'
  at: number
  teamId: string
  /** Vide : l'équipe sort de la liste, ses votes sont perdus. */
  costume: string
}

export interface CostumeVoteOpened {
  type: 'costumeVoteOpened'
  at: number
}

export interface CostumeVoteClosed {
  type: 'costumeVoteClosed'
  at: number
}

export interface CostumeVoteRevealed {
  type: 'costumeVoteRevealed'
  at: number
}

/** Pas dans le journal ni diffusé au public : il y en a des centaines. */
export interface CostumeVoteCast {
  type: 'costumeVoteCast'
  at: number
  voterId: string
  teamId: string
}

export type CostumeEvent = CostumeSet | CostumeVoteOpened | CostumeVoteClosed | CostumeVoteRevealed | CostumeVoteCast

/** Les événements qui ne changent rien de public et n'ont pas leur place au journal. */
export const isBallot = (event: { type: string }): boolean => event.type === 'costumeVoteCast'

// --- État ------------------------------------------------------------------

/** `idle` : jamais ouvert ; `closed` : fermé, peut être rouvert ; `revealed` : figé. */
export type CostumeVoteStatus = 'idle' | 'open' | 'closed' | 'revealed'

export interface CostumeState {
  status: CostumeVoteStatus
  /** Nom du déguisement, par id d'équipe (seulement les candidates). */
  costumes: Record<string, string>
  /** Dernier choix de chaque navigateur : id d'équipe, par jeton. */
  votes: Record<string, string>
}

export const initialCostume = (): CostumeState => ({ status: 'idle', costumes: {}, votes: {} })

// --- decide / evolve -------------------------------------------------------

export function decideCostume(state: EditionState, command: CostumeCommand, ctx: Ctx): Decision<CostumeEvent> {
  const { status, costumes, votes } = state.costume
  if (status === 'revealed') return refuse('Le résultat du vote des déguisements est révélé : tout est figé.')
  switch (command.type) {
    case 'setCostume': {
      const team = state.teams.find((t) => t.id === command.teamId)
      if (!team) return refuse("Cette équipe n'est pas inscrite.")
      if (typeof command.costume !== 'string') return refuse('Nom de déguisement illisible.')
      const costume = command.costume.trim().replace(/\s+/g, ' ')
      if (costume.length > COSTUME_MAX_LENGTH) return refuse(`Nom de déguisement trop long (${COSTUME_MAX_LENGTH} caractères au plus).`)
      if (costume && teamStatuses(state).get(team.id) === 'waitlist') return refuse(`« ${teamName(team)} » est en liste d’attente.`)
      if (costume === (costumes[team.id] ?? '')) return accept()
      if (!costume && status === 'open' && candidates(state).length === 1) {
        return refuse('C’est la dernière équipe déguisée : fermez d’abord le vote.')
      }
      return accept({ type: 'costumeSet', at: ctx.now, teamId: team.id, costume })
    }
    case 'openCostumeVote':
      if (status === 'open') return refuse('Le vote des déguisements est déjà ouvert.')
      if (candidates(state).length === 0) return refuse('Aucune équipe déguisée : saisissez d’abord les déguisements (onglet Pointage).')
      return accept({ type: 'costumeVoteOpened', at: ctx.now })
    case 'closeCostumeVote':
      if (status !== 'open') return refuse('Le vote des déguisements n’est pas ouvert.')
      return accept({ type: 'costumeVoteClosed', at: ctx.now })
    case 'revealCostumeVote':
      if (status !== 'closed') return refuse('Fermez d’abord le vote des déguisements.')
      return accept({ type: 'costumeVoteRevealed', at: ctx.now })
    case 'castCostumeVote': {
      if (status !== 'open') return refuse('Le vote du meilleur déguisement est fermé.')
      if (typeof command.voterId !== 'string' || !VOTER_ID.test(command.voterId)) return refuse('Vote illisible.')
      if (!candidates(state).some((c) => c.team.id === command.teamId)) return refuse('Cette équipe n’est pas dans la liste des déguisements.')
      if (votes[command.voterId] === command.teamId) return accept()
      return accept({ type: 'costumeVoteCast', at: ctx.now, voterId: command.voterId, teamId: command.teamId })
    }
  }
}

export function evolveCostume(state: EditionState, event: CostumeEvent): EditionState {
  const c = state.costume
  switch (event.type) {
    case 'costumeSet': {
      const costumes = { ...c.costumes }
      let votes = c.votes
      if (event.costume) costumes[event.teamId] = event.costume
      else {
        delete costumes[event.teamId]
        votes = Object.fromEntries(Object.entries(votes).filter(([, teamId]) => teamId !== event.teamId))
      }
      return { ...state, costume: { ...c, costumes, votes } }
    }
    case 'costumeVoteOpened':
      return { ...state, costume: { ...c, status: 'open' } }
    case 'costumeVoteClosed':
      return { ...state, costume: { ...c, status: 'closed' } }
    case 'costumeVoteRevealed':
      return { ...state, costume: { ...c, status: 'revealed' } }
    case 'costumeVoteCast':
      return { ...state, costume: { ...c, votes: { ...c.votes, [event.voterId]: event.teamId } } }
  }
}

// --- Vues ------------------------------------------------------------------

export interface CostumeCandidate {
  team: TeamRef
  costume: string
}

/** Candidates : équipes encore dans l'édition, hors liste d'attente, avec un déguisement ; par ordre alphabétique du déguisement. */
export function candidates(state: EditionState): CostumeCandidate[] {
  const statuses = teamStatuses(state)
  return state.teams
    .filter((t) => state.costume.costumes[t.id] && statuses.get(t.id) !== 'waitlist')
    .map((t) => ({ team: { id: t.id, name: teamName(t) }, costume: state.costume.costumes[t.id] }))
    .sort((a, b) => a.costume.localeCompare(b.costume, 'fr', { sensitivity: 'base' }) || a.team.name.localeCompare(b.team.name, 'fr'))
}

export interface CostumeResult extends CostumeCandidate {
  votes: number
  /** 1 = en tête ; les ex-aequo partagent le rang. */
  rank: number
}

/** Classement des candidates par voix (ex-aequo au même rang, puis ordre alphabétique). */
export function costumeResults(state: EditionState): CostumeResult[] {
  const counts = new Map<string, number>()
  for (const teamId of Object.values(state.costume.votes)) counts.set(teamId, (counts.get(teamId) ?? 0) + 1)
  const rows = candidates(state)
    .map((c) => ({ ...c, votes: counts.get(c.team.id) ?? 0 }))
    .sort((a, b) => b.votes - a.votes)
  return rows.map((row) => ({ ...row, rank: rows.findIndex((r) => r.votes === row.votes) + 1 }))
}

/** Côté public : la liste et, une fois révélé seulement, le podium (rangs 1 à 3, ex-aequo compris). */
export interface PublicCostumeVote {
  status: CostumeVoteStatus
  candidates: CostumeCandidate[]
  /** Vide tant que le résultat n'est pas révélé. */
  podium: CostumeResult[]
}

export function publicCostumeVote(state: EditionState): PublicCostumeVote {
  const { status } = state.costume
  return {
    status,
    candidates: candidates(state),
    podium: status === 'revealed' ? costumeResults(state).filter((r) => r.votes > 0 && r.rank <= 3) : [],
  }
}

/** Côté console : les compteurs en direct. */
export interface AdminCostumeVote {
  status: CostumeVoteStatus
  results: CostumeResult[]
  /** Navigateurs dont le vote compte (sur une candidate). */
  voters: number
}

export function adminCostumeVote(state: EditionState): AdminCostumeVote {
  const results = costumeResults(state)
  return { status: state.costume.status, results, voters: results.reduce((sum, r) => sum + r.votes, 0) }
}
