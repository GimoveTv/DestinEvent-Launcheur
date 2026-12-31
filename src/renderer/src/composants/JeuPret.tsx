import { useEffect, useState } from 'react'
import type { EtatJeu } from '../../../commun/types'
import { appeler, message } from '../pont'

interface Props { occupe: boolean; surErreur(t: string): void }

/** Le pack est-il déjà là ? Sinon, un bouton pour le prendre avant la foule. */
export function JeuPret({ occupe, surErreur }: Props): React.JSX.Element {
  const [e, setE] = useState<EtatJeu | null | 'panne'>(null)
  useEffect(() => {
    if (occupe) return
    let vivant = true
    void appeler(window.destin.etatJeu()).then(x => { if (vivant) setE(x) }).catch(() => { if (vivant) setE('panne') })
    return () => { vivant = false }
  }, [occupe])
  if (occupe) return <p>Préparation en cours…</p>
  if (e === null) return <p>Vérification…</p>
  if (e === 'panne') return <p>Mods vérifiés à chaque lancement.</p>
  if (e.pret) return <p>Pack {e.version} prêt, rien à télécharger.</p>
  return <p>{e.installe ? `Pack ${e.version} : ${Math.max(1, Math.round(e.octets / 1e6))} Mo à prendre.` : 'Pas encore installé.'} <button className="lien" onClick={() => void appeler(window.destin.precharger()).catch(x => surErreur(message(x)))}>Télécharger en avance</button></p>
}