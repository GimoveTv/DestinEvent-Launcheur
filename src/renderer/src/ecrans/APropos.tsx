import logo from '../../assets/logo.png'
import legal from '../../../commun/legal.json'
import type { MiseAJour } from '../../../commun/types'
import { etatLauncher } from '../format'
import { appeler, message } from '../pont'

interface Props { version: string; maj: MiseAJour; occupe: boolean; surErreur(t: string): void }

const Texte = ({ nom, parties }: { nom: string; parties: { titre: string; texte: string[] }[] }): React.JSX.Element =>
  <details className="legal"><summary>{nom}</summary>
    <p className="aide">Version du {legal.date}</p>
    {parties.map(p => <section key={p.titre}><h4>{p.titre}</h4>{p.texte.map(t => <p key={t}>{t}</p>)}</section>)}
  </details>

/** Version, mise à jour et textes légaux. Les textes viennent de commun/legal.json, que le site affiche aussi. */
export function APropos({ version, maj, occupe, surErreur }: Props): React.JSX.Element {
  return <>
    <div className="apropos"><img src={logo} alt="" /><div><strong>DestinEvent Launcher</strong><p>Version {version}</p><p role="status">{etatLauncher(maj)}</p></div>
      {maj.etat === 'prete' ? <button disabled={occupe} onClick={() => void appeler(window.destin.installerMiseAJour()).catch(e => surErreur(message(e)))}>Installer maintenant</button>
        : <button disabled={maj.etat !== 'a-jour' && maj.etat !== 'echec'} onClick={() => void window.destin.chercherMiseAJour()}>Chercher une mise à jour</button>}
    </div>
    <p className="aide">Le launcher se met à jour tout seul depuis GitHub, à l'ouverture puis toutes les heures. Il ne coupe jamais une partie.</p>
    <Texte nom="Conditions générales d'utilisation" parties={legal.cgu} />
    <Texte nom="Confidentialité" parties={legal.confidentialite} />
    <h4>Projet non affilié</h4>
    <div className="affiliation">{legal.affiliation.map(t => <p key={t}>{t}</p>)}</div>
  </>
}
