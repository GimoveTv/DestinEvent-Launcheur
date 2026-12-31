import { useEffect, useRef, useState } from 'react'
import type { Amis, Geste, Presence } from '../../../commun/types'
import { Icone } from '../composants/Icone'
import { Personnage, useSkin } from '../composants/Skin'
import { appeler, message } from '../pont'

export interface Quidam { uuid: string; pseudo: string; presence?: Presence; vu: number | null }
interface Props {
  qui: Quidam; amis: Amis; anime: boolean; info: string; etat: string
  agir(a: { uuid: string; pseudo: string }, g: Geste): void; ajouter(pseudo: string): void; ecrire(uuid: string): void; fermer(): void
}

/** Profil d'un joueur : son personnage entier, sa présence et ce qu'on peut faire avec lui. */
export function Fiche({ qui, amis, anime, info, etat, agir, ajouter, ecrire, fermer }: Props): React.JSX.Element {
  const boite = useRef<HTMLDialogElement>(null), skin = useSkin(qui.uuid)
  useEffect(() => { boite.current?.showModal() }, [])
  const [genre, setGenre] = useState<'bug' | 'comportement' | null>(null), [texte, setTexte] = useState(''), [envoi, setEnvoi] = useState(false), [retour, setRetour] = useState('')
  const signaler = async (): Promise<void> => {
    if (!genre || envoi) return
    setEnvoi(true)
    try { await appeler(window.destin.signaler({ genre, cible: qui.pseudo, texte })); setGenre(null); setTexte(''); setRetour('Signalement envoyé au staff. Merci.') } catch (e) { setRetour(message(e)) } finally { setEnvoi(false) }
  }
  const dans = (l: { uuid: string }[]): boolean => l.some(a => a.uuid === qui.uuid)
  const ami = dans(amis.amis), recue = dans(amis.recues), envoyee = dans(amis.envoyees), bloque = dans(amis.bloques)
  return (
    <dialog ref={boite} className="profil" aria-label={`Profil de ${qui.pseudo}`} onClose={fermer} onClick={e => { if (e.target === e.currentTarget) boite.current?.close() }}>
      <div className="dedans-profil">
        <Personnage skin={skin} anime={anime} nom={qui.pseudo} />
        <div className="details">
          <h2>{qui.pseudo}</h2>
          <p className={`presence ${qui.presence ?? ''}`}><i />{etat}</p>
          <p className="relation">{ami ? 'Vous êtes amis.' : recue ? 'Veut devenir ton ami.' : envoyee ? 'Demande envoyée, en attente de réponse.' : bloque ? 'Bloqué : ne peut plus t\'écrire.' : 'Pas encore dans tes amis.'}</p>
          {genre ? <form className="signalement" onSubmit={e => { e.preventDefault(); void signaler() }}>
            <div className="onglets"><button type="button" aria-pressed={genre === 'comportement'} onClick={() => setGenre('comportement')}>Comportement</button><button type="button" aria-pressed={genre === 'bug'} onClick={() => setGenre('bug')}>Bug</button></div>
            <textarea aria-label="Ce qui s'est passé" placeholder="Que s'est-il passé, et quand ?" maxLength={1000} rows={4} value={texte} onChange={e => setTexte(e.target.value)} autoFocus />
            <p className="aide">Le staff verra ton pseudo et celui de {qui.pseudo}.</p>
            <div className="boutons"><button className="plein" disabled={texte.trim().length < 5 || envoi}>Envoyer au staff</button><button type="button" onClick={() => { setGenre(null); setRetour('') }}>Annuler</button></div>
          </form> : <div className="boutons">
            {ami && <button className="plein" onClick={() => ecrire(qui.uuid)}>Envoyer un message</button>}
            {recue && <><button className="plein" onClick={() => agir(qui, 'accepter')}>Accepter</button><button onClick={() => agir(qui, 'retirer')}>Refuser</button></>}
            {envoyee && <button onClick={() => agir(qui, 'retirer')}>Annuler la demande</button>}
            {bloque && <button onClick={() => agir(qui, 'debloquer')}>Débloquer</button>}
            {!ami && !recue && !envoyee && !bloque && <button className="plein" onClick={() => ajouter(qui.pseudo)}>Ajouter en ami</button>}
          </div>}
          <p className="aide" role="status">{retour || info}</p>
          {!genre && <button className="lien signaler" onClick={() => { setRetour(''); setGenre('comportement') }}>Signaler</button>}
        </div>
        <button className="croix" aria-label="Fermer le profil" onClick={() => boite.current?.close()}><Icone nom="fermer" /></button>
      </div>
    </dialog>
  )
}
