import { useState } from 'react'
import type { CostumeVoteStatus } from '../../engine/index.ts'
import { publicLink, sendCommand } from '../api.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import type { TabProps } from './tabs.tsx'
import { useRefusal } from './useRefusal.ts'

const STATUS_LABELS: Record<CostumeVoteStatus, string> = {
  idle: 'pas encore ouvert',
  open: 'ouvert : les téléphones votent',
  closed: 'fermé (les votes sont gardés, il peut être rouvert)',
  revealed: 'résultat révélé : tout est figé',
}

type Action = 'openCostumeVote' | 'closeCostumeVote' | 'revealCostumeVote'

/**
 * Onglet « Déguisements » : ouvrir, fermer, rouvrir puis révéler le vote du
 * meilleur déguisement, avec les compteurs en direct (jamais montrés au
 * public avant la révélation). Les noms se saisissent dans l'onglet Pointage.
 */
export function CostumeTab({ view }: TabProps) {
  const [refusal, setRefusal] = useRefusal(view)
  const [busy, setBusy] = useState(false)
  const [confirmReveal, setConfirmReveal] = useState(false)
  const { status, results, voters } = view.costumeVote

  const act = async (type: Action) => {
    setBusy(true)
    const result = await sendCommand(view.id, { type })
    setBusy(false)
    setRefusal(result.ok ? null : result.reason)
  }

  return (
    <div className="stack">
      <section className="panel">
        <h2>Vote du meilleur déguisement</h2>
        <p>
          Vote : <strong>{STATUS_LABELS[status]}</strong>
          {status !== 'idle' && (
            <span className="muted">
              {' '}
              · {voters} vote{voters > 1 ? 's' : ''}
            </span>
          )}
        </p>
        <p className="muted small">
          Tout le monde vote depuis la{' '}
          <a href={publicLink('e', view, true)} target="_blank" rel="noreferrer">
            page publique
          </a>{' '}
          (le QR code de la télé), un vote par téléphone. Pendant le vote, la télé affiche l’appel au vote ; les compteurs ne sont visibles qu’ici jusqu’à
          « Révéler ».
        </p>
        <div className="actions">
          {status !== 'open' && status !== 'revealed' && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act('openCostumeVote')}>
              {status === 'closed' ? 'Rouvrir le vote' : 'Ouvrir le vote'}
            </button>
          )}
          {status === 'open' && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act('closeCostumeVote')}>
              Fermer le vote
            </button>
          )}
          {status === 'closed' && (
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirmReveal(true)}>
              Révéler le résultat
            </button>
          )}
        </div>
        {refusal && (
          <p className="refusal" role="alert">
            {refusal}
          </p>
        )}
      </section>

      <section className="panel">
        <h2>Équipes déguisées ({results.length})</h2>
        {results.length === 0 ? (
          <p className="muted">Aucune équipe déguisée : ajoutez les déguisements dans l’onglet Pointage (bouton « Déguisement » sur chaque équipe).</p>
        ) : (
          <table className="costume-results">
            <thead>
              <tr>
                <th className="num">Rang</th>
                <th>Déguisement</th>
                <th>Équipe</th>
                <th className="num">Votes</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.team.id}>
                  <td className="num">{r.votes > 0 ? r.rank : '–'}</td>
                  <td>{r.costume}</td>
                  <td>{r.team.name}</td>
                  <td className="num">{r.votes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {confirmReveal && (
        <ConfirmDialog
          title="Révéler le résultat ?"
          confirmLabel="Oui, révéler"
          onConfirm={() => {
            setConfirmReveal(false)
            void act('revealCostumeVote')
          }}
          onCancel={() => setConfirmReveal(false)}
        >
          <p>Le podium s’affiche sur la télé et les téléphones. Ensuite, le vote ne peut plus être rouvert ni les déguisements modifiés.</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
