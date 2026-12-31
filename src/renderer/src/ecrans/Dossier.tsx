import { useEffect, useState } from 'react'
import type { Dossier as Contenu, MonPersonnage, Profil } from '../../../commun/types'
import { Frimousse } from '../composants/Skin'
import { duree } from '../format'
import { appeler, message } from '../pont'

const ISSUES = { vecue: 'Tu en es revenu entier.', blessee: 'Elle t\'a coûté quelque chose.', finale: 'Tu n\'en es pas revenu.' } as const
const date = (s: number): string => new Date(s * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/** Carte d'identité et boucles vécues. Le site n'envoie que des dates et des vies : rien ici ne peut révéler la suite. */
export function Dossier({ profil, perso }: { profil: Profil; perso: MonPersonnage | null }): React.JSX.Element {
  const [d, setD] = useState<Contenu | null>(null), [panne, setPanne] = useState('')
  useEffect(() => {
    let vivant = true
    void appeler(window.destin.dossier()).then(x => { if (vivant) { setD(x); setPanne('') } }).catch(e => { if (vivant) setPanne(message(e)) })
    return () => { vivant = false }
  }, [profil.uuid, perso])
  const boucles = d ? [...d.boucles].reverse() : [], etat = !perso?.viesMax ? 'Non classé' : perso.elimine ? 'Éliminé' : perso.vies === 1 ? 'En sursis' : 'En vie'
  return (
    <div className="dossier">
      <section className="carte-rp" aria-label="Carte d'identité">
        <header><span>Commune de Val-Cendre</span><span>Carte d'identité</span></header>
        <div>
          <Frimousse uuid={profil.uuid} />
          <dl>
            <dt>Nom</dt><dd>{perso?.nom || 'À déclarer à la mairie'}</dd>
            <dt>Alias</dt><dd>{profil.pseudo}</dd>
            <dt>Matricule</dt><dd>{d?.matricule ?? '······'}</dd>
            <dt>Arrivée</dt><dd>{d?.arrivee ? date(d.arrivee) : 'pas encore'}</dd>
          </dl>
        </div>
        <footer>
          <span className="bougies" role="img" aria-label={perso?.viesMax ? `${perso.vies} vies sur ${perso.viesMax}` : 'Pas de vies comptées'}>{Array.from({ length: perso?.viesMax ?? 0 }, (_, i) => <i key={i} className={i < perso!.vies ? 'allumee' : ''} />)}</span>
          <strong className={perso?.viesMax && (perso.elimine || perso.vies === 1) ? 'tampon rouge' : 'tampon'}>{etat}</strong>
        </footer>
      </section>
      <section className="frise">
        <h3>Archive des boucles</h3>
        {panne ? <p className="vide">{panne}</p> : !d ? <p className="vide">Ouverture du dossier…</p> : !boucles.length ? <p className="vide">Aucune boucle vécue. La première commence à la mairie.</p>
          : <ol>{boucles.map(b => <li key={b.debut} className={`issue-${b.issue}`}>
              <h4>Boucle {b.boucle}</h4><time>{date(b.debut)}{b.fin - b.debut > 60 && `, ${duree(b.fin - b.debut)}`}</time>
              <p>{ISSUES[b.issue]}{b.perdues > 0 && ` ${b.perdues} vie${b.perdues > 1 ? 's' : ''} perdue${b.perdues > 1 ? 's' : ''}.`}</p>
            </li>)}</ol>}
      </section>
    </div>
  )
}