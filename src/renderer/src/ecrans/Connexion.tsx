import { useState } from 'react'
import logo from '../../assets/logo.png'
import type { Demarrage, Profil } from '../../../commun/types'
import { appeler, message } from '../pont'

interface Props { depart: Demarrage; erreurInitiale: string | null; essayer: (() => void) | null; surConnexion(p: Profil): void; reessayer(): void }

export function Connexion({ depart, erreurInitiale, essayer, surConnexion, reessayer }: Props): React.JSX.Element {
  const [attente, setAttente] = useState(false)
  const [erreur, setErreur] = useState(erreurInitiale)
  const connecter = async (test: boolean): Promise<void> => {
    setErreur(null); setAttente(true)
    try { surConnexion(await appeler(window.destin.connexion(test))) } catch (e) { setErreur(message(e)) } finally { setAttente(false) }
  }
  return (
    <main className="connexion">
      <img className="logo" src={logo} alt="DestinEvent" />
      <p className="accroche">Vous êtes déjà venus.</p>
      {attente
        ? <div className="attente"><p role="status">Termine la connexion dans la fenêtre Microsoft.</p><button className="lien" onClick={() => void window.destin.annulerConnexion()}>Annuler</button></div>
        : <button className="principal" autoFocus onClick={() => void connecter(false)}>
            <svg viewBox="0 0 21 21" aria-hidden="true"><path fill="#f35325" d="M0 0h10v10H0z" /><path fill="#81bc06" d="M11 0h10v10H11z" /><path fill="#05a6f0" d="M0 11h10v10H0z" /><path fill="#ffba08" d="M11 11h10v10H11z" /></svg>
            Se connecter avec Microsoft
          </button>}
      {erreur && !attente && <div className="erreur" role="alert"><p>{erreur}</p>{erreurInitiale === erreur && <button className="lien" onClick={reessayer}>Réessayer</button>}</div>}
      {essayer && !attente && <button className="lien" onClick={essayer}>Essayer avec un compte de test</button>}
      {depart.modeTest && !attente && <button className="lien" onClick={() => void connecter(true)}>Mode test : entrer comme {depart.modeTest}</button>}
    </main>
  )
}