import logo from '../../assets/logo.png'
import type { Demarrage, MiseAJour, Statut } from '../../../commun/types'
import { JeuPret } from '../composants/JeuPret'
import { etatLauncher } from '../format'
import { ListeActus, type Nouvelles } from './Actus'

interface Props { depart: Demarrage; statut: Statut | null; actus: Nouvelles; maj: MiseAJour; occupe: boolean; versActus(): void; surErreur(t: string): void }

const TITRES = { 'en-ligne': 'En ligne', 'hors-ligne': 'Hors ligne', maintenance: 'Maintenance' } as const

export function Accueil({ depart, statut, actus, maj, occupe, versActus, surErreur }: Props): React.JSX.Element {
  return (
    <main className="accueil">
      <div className="affiche"><img className="logo" src={logo} alt="DestinEvent" /><p className="accroche">Vous êtes déjà venus.</p></div>
      <div className="fiches">
        <section className={`fiche serveur ${statut?.etat ?? 'inconnu'}`} role="status">
          <h2>{depart.nomServeur}{statut && <small className="direct" title="Actualisé tout seul">En direct</small>}</h2>
          <strong><i />{statut ? TITRES[statut.etat] : 'Recherche…'}</strong>
          <p>{statut?.etat === 'en-ligne' ? `${statut.joueurs} / ${statut.max} ${statut.max > 1 ? 'joueurs' : 'joueur'}${statut.boucle ? ` · ${statut.boucle}` : ''}` : statut?.etat === 'hors-ligne' ? 'Le serveur ne répond pas pour le moment.' : statut?.message}</p>
        </section>
        <section className="fiche"><h2>Jeu</h2><strong>Minecraft {depart.minecraft}</strong><JeuPret occupe={occupe} surErreur={surErreur} /></section>
        <section className="fiche"><h2>Launcher</h2><strong>Version {depart.version}</strong><p>{etatLauncher(maj)}</p></section>
      </div>
      <aside aria-labelledby="titre-actus">
        <header><h2 id="titre-actus">Actualités</h2>{Array.isArray(actus) && actus.length > 2 && <button className="lien" onClick={versActus}>Tout voir</button>}</header>
        <div className="defile" tabIndex={0}><ListeActus actus={actus} max={2} /></div>
      </aside>
    </main>
  )
}
