import logo from '../../assets/logo.png'
import legal from '../../../commun/legal.json'
import type { MiseAJour } from '../../../commun/types'
import { Icone } from '../composants/Icone'
import { etatLauncher } from '../format'
import { appeler, message } from '../pont'

interface Props { version: string; site: string; maj: MiseAJour; occupe: boolean; surErreur(t: string): void }

const Lien = ({ nom, detail, icone, url }: { nom: string; detail: string; icone: 'texte' | 'cadenas'; url: string }): React.JSX.Element =>
  <button className="porte-texte" onClick={() => void window.destin.ouvrirLien(url)}><Icone nom={icone} /><span><strong>{nom}</strong>{detail}</span><Icone nom="sortie" /></button>

/** Version, mise à jour et textes légaux. Les conditions et la confidentialité s'ouvrent sur le site, dans le navigateur. */
export function APropos({ version, site, maj, occupe, surErreur }: Props): React.JSX.Element {
  return <>
    <div className="apropos"><img src={logo} alt="" /><div><strong>DestinEvent Launcher</strong><p>Version {version}</p><p role="status">{etatLauncher(maj)}</p></div>
      {maj.etat === 'prete' ? <button disabled={occupe} onClick={() => void appeler(window.destin.installerMiseAJour()).catch(e => surErreur(message(e)))}>Installer maintenant</button>
        : <button disabled={maj.etat !== 'a-jour' && maj.etat !== 'echec'} onClick={() => void window.destin.chercherMiseAJour()}>Chercher une mise à jour</button>}
    </div>
    <p className="aide">Le launcher se met à jour tout seul depuis GitHub, à l'ouverture puis toutes les heures. Il ne coupe jamais une partie.</p>
    <div className="portes">
      <Lien nom="Conditions d'utilisation" detail="Les règles du launcher et du site" icone="texte" url={`${site}/legal/#cgu`} />
      <Lien nom="Confidentialité" detail="Ce qu'on garde, et pourquoi" icone="cadenas" url={`${site}/legal/#confidentialite`} />
    </div>
    <h4>Projet non affilié</h4>
    <div className="affiliation">{legal.affiliation.map(t => <p key={t}>{t}</p>)}</div>
  </>
}
