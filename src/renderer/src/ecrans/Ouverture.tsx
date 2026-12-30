import logo from '../../assets/logo.png'
import type { MiseAJour } from '../../../commun/types'

interface Props { maj: MiseAJour; erreur: string | null; reessayer(): void }

/** Premier écran : le launcher se met à jour tout seul avant de s'ouvrir. */
export function Ouverture({ maj, erreur, reessayer }: Props): React.JSX.Element {
  const part = maj.etat === 'telechargement' ? maj.part : maj.etat === 'installation' ? 1 : null
  const texte = maj.etat === 'recherche' ? "Recherche d'une mise à jour" : maj.etat === 'telechargement' ? `Téléchargement de la version ${maj.version}` : maj.etat === 'installation' ? 'Installation. Le launcher va se rouvrir tout seul.' : 'Ouverture'
  return (
    <main className="ouverture">
      <img className="logo" src={logo} alt="DestinEvent" />
      {erreur
        ? <div className="erreur" role="alert"><p>{erreur}</p><button className="lien" onClick={reessayer}>Réessayer</button></div>
        : <div className="etape">
            <p role="status">{texte}</p>
            <div className={`barre ${part === null ? 'infinie' : ''}`}><i style={{ width: part === null ? undefined : `${part * 100}%` }} /></div>
            <div className="suite">{maj.etat === 'telechargement' && <button className="lien" onClick={() => void window.destin.reporterMiseAJour()}>Ouvrir sans attendre</button>}</div>
          </div>}
    </main>
  )
}
