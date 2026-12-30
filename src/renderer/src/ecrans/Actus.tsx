import type { Actu } from '../../../commun/types'
import { jour } from '../format'

export type Nouvelles = Actu[] | 'panne' | null

/** Liste des actualités ; « max » la raccourcit pour l'accueil. */
export function ListeActus({ actus, max = Infinity }: { actus: Nouvelles; max?: number }): React.JSX.Element {
  if (actus === null) return <p className="vide">Chargement…</p>
  if (actus === 'panne') return <p className="vide">Les actualités ne répondent pas. Nouvel essai dans quelques minutes.</p>
  if (!actus.length) return <p className="vide">Rien à signaler. Pour l'instant.</p>
  return <>{actus.slice(0, max).map(a => (
    <article key={`${a.date}${a.titre}`} className={/teaser/i.test(a.etiquette) ? 'teaser' : ''}>
      {a.etiquette && <span className="etiquette">{a.etiquette}</span>}
      <h3>{a.titre}</h3><p>{a.contenu}</p>
      <footer>{[jour(a.date), a.auteur].filter(Boolean).join(' · ')}{a.lien && <button className="lien" onClick={() => void window.destin.ouvrirLien(a.lien!)}>En savoir plus</button>}</footer>
    </article>
  ))}</>
}

export const Actus = ({ actus }: { actus: Nouvelles }): React.JSX.Element => <main className="page"><h1>Actualités</h1><div className="fil defile" tabIndex={0}><ListeActus actus={actus} /></div></main>
