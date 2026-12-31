import { useEffect, useRef, useState } from 'react'
import type { ActionEssai } from '../../../commun/types'

const SITUATIONS: [titre: string, actions: [ActionEssai, string][]][] = [
  ['Amis', [['demande', 'Demande d\'ami'], ['message', 'Message']]],
  ['Joueur', [['derniere-vie', 'Dernière vie'], ['elimine', 'Éliminé']]],
  ['Staff', [['maintenance', 'Maintenance'], ['rebours', 'Compte à rebours'], ['annonce', 'Annonce'], ['reponse', 'Réponse à un ticket']]],
  ['Signaux', [['glitch', 'Interférence'], ['radio', 'Radio'], ['avis', 'Avis de recherche'], ['code', 'Message codé']]],
  ['Pannes', [['erreur', 'Plantage du jeu'], ['panne', 'Site injoignable']]]
]

/** Commandes du mode test, dans la barre de titre : chacune provoque une situation à regarder. Rien ne part vers le site. */
export function Essai({ actifs, faire }: { actifs: ReadonlySet<ActionEssai>; faire(a: ActionEssai): void }): React.JSX.Element {
  const [ouvert, setOuvert] = useState(false), menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: PointerEvent): void => { if (!menu.current?.contains(e.target as Node)) setOuvert(false) }
    addEventListener('pointerdown', dehors)
    return () => removeEventListener('pointerdown', dehors)
  }, [ouvert])
  return (
    <div className="essai" role="group" aria-label="Mode test">
      <strong>Mode test</strong>
      <div className="menu-essai" ref={menu} onKeyDown={e => { if (e.key === 'Escape') setOuvert(false) }}>
        <button aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>Montrer une situation</button>
        {ouvert && <div className="deroule">{SITUATIONS.map(([t, l]) => <div key={t}><h3>{t}</h3>{l.map(([a, nom]) => <button key={a} aria-pressed={actifs.has(a)} onClick={() => { setOuvert(false); faire(a) }}>{nom}</button>)}</div>)}</div>}
      </div>
      <button className="sortir" onClick={() => faire('quitter')}>Quitter le test</button>
    </div>
  )
}
