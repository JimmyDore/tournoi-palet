import { useState } from 'react'
import type { CostumeResult, PublicView } from '../../engine/index.ts'
import { postJson } from '../api.ts'

// Vote du meilleur déguisement sur `/e/:id` : un vote par navigateur
// (jeton aléatoire gardé dans localStorage), modifiable tant que le vote est
// ouvert. Le choix est aussi gardé ici pour le surligner : le serveur ne
// renvoie jamais les votes au public.

const VOTER_KEY = 'tournoi-palet:votant'
const choiceKey = (editionId: string) => `tournoi-palet:deguisement:${editionId}`

/** Sans stockage (navigation privée stricte), un jeton pour la visite seulement. */
let memoryVoterId: string | null = null

function voterId(): string {
  try {
    const stored = localStorage.getItem(VOTER_KEY)
    if (stored) return stored
  } catch {
    // stockage bloqué
  }
  const fresh = memoryVoterId ?? randomId()
  memoryVoterId = fresh
  try {
    localStorage.setItem(VOTER_KEY, fresh)
  } catch {
    // le jeton vaut pour cette visite
  }
  return fresh
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function readChoice(editionId: string): string | null {
  try {
    return localStorage.getItem(choiceKey(editionId))
  } catch {
    return null
  }
}

function saveChoice(editionId: string, teamId: string) {
  try {
    localStorage.setItem(choiceKey(editionId), teamId)
  } catch {
    // le choix ne sera pas surligné à la prochaine visite
  }
}

/** Carte du vote, en haut de la page : rien tant que le vote n'a jamais été ouvert. */
export function CostumeVote({ view, k }: { view: PublicView; k?: string | null }) {
  const { status, candidates, podium } = view.costumeVote
  const [choice, setChoice] = useState<string | null>(() => readChoice(view.id))
  const [sending, setSending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (status === 'idle') return null
  if (status === 'revealed') return <CostumePodium rows={podium} />
  if (status === 'closed') {
    return (
      <section className="card costume-vote" aria-label="Vote du meilleur déguisement">
        <h2 className="card-title">Meilleur déguisement</h2>
        <p className="muted">Le vote est fermé. Résultat annoncé bientôt !</p>
      </section>
    )
  }

  // Un choix dont l'équipe a quitté la liste ne compte plus.
  const current = candidates.some((c) => c.team.id === choice) ? choice : null

  const vote = async (teamId: string) => {
    if (sending || teamId === current) return
    setSending(teamId)
    setError(null)
    const url = `/api/public/editions/${encodeURIComponent(view.id)}/costume-vote${k ? `?k=${encodeURIComponent(k)}` : ''}`
    const result = await postJson<{ ok: true }>(url, { voterId: voterId(), teamId })
    setSending(null)
    if (!result.ok) return setError(result.reason)
    saveChoice(view.id, teamId)
    setChoice(teamId)
  }

  return (
    <section className="card costume-vote open" aria-label="Vote du meilleur déguisement">
      <h2 className="card-title">Votez pour le meilleur déguisement</h2>
      <p className="muted small">
        {current ? 'Merci ! Vous pouvez changer d’avis jusqu’à la fermeture du vote.' : 'Un vote par téléphone, modifiable jusqu’à la fermeture.'}
      </p>
      <ul className="costume-choices">
        {candidates.map((c) => {
          const chosen = c.team.id === current
          return (
            <li key={c.team.id}>
              <button
                type="button"
                className={`costume-choice${chosen ? ' chosen' : ''}`}
                aria-pressed={chosen}
                disabled={sending !== null}
                onClick={() => vote(c.team.id)}
              >
                <span className="costume-choice-name">{c.costume}</span>
                <span className="costume-choice-team">{c.team.name}</span>
                {chosen && <span className="costume-choice-mark">Mon vote</span>}
                {sending === c.team.id && <span className="costume-choice-mark">Envoi…</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {error && (
        <p className="refusal" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

function CostumePodium({ rows }: { rows: CostumeResult[] }) {
  return (
    <section className="card costume-vote" aria-label="Meilleur déguisement">
      <h2 className="card-title">Meilleur déguisement</h2>
      {rows.length === 0 ? (
        <p className="muted">Aucun vote.</p>
      ) : (
        <ol className="costume-podium">
          {rows.map((r) => (
            <li key={r.team.id} className={r.rank === 1 ? 'first' : undefined}>
              <span className="costume-podium-rank">{r.rank === 1 ? '1er' : `${r.rank}e`}</span>
              <span className="costume-podium-name">
                {r.costume}
                <small>{r.team.name}</small>
              </span>
              <span className="costume-podium-votes">
                {r.votes} vote{r.votes > 1 ? 's' : ''}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
