import logo from '../../assets/logo.png'
import type { Fermeture } from '../../../commun/types'

interface Props { fermeture: Fermeture; connecte: boolean; staff: boolean; panel: boolean; entrer(): void; ouvrirPanel(): void }

/** « **mot** » passe en gras, comme sur Discord. */
const gras = (t: string): React.ReactNode[] => t.split(/\*\*(.+?)\*\*/s).map((m, i) => i % 2 ? <strong key={i}>{m}</strong> : m)

/** Le launcher est fermé par le staff : rien d'autre n'est accessible. */
export function Maintenance({ fermeture: f, connecte, staff, panel, entrer, ouvrirPanel }: Props): React.JSX.Element {
  return (
    <main className="travaux defile">
      <div>
        <img className="logo" src={logo} alt="DestinEvent" />
        <h1>{gras(f.titre)}</h1>
        <div className="ruban"><i /></div>
        <div className="annonce">{f.texte.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map((p, i) => <p key={i}>{gras(p)}</p>)}</div>
        <div className="boutons">
          {f.discord && <button className="plein" onClick={() => void window.destin.ouvrirLien(f.discord!)}>Suivre sur Discord</button>}
          {panel && <button onClick={ouvrirPanel}>Panel staff</button>}
          {connecte ? staff && <button onClick={entrer}>Entrer quand même</button> : <button onClick={entrer}>Connexion du staff</button>}
        </div>
        <p className="aide">Le launcher se rouvrira tout seul.</p>
      </div>
    </main>
  )
}
