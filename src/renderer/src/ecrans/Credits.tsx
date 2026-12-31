import { useEffect, useRef } from 'react'
import logo from '../../assets/logo.png'
import type { MonPersonnage, Profil } from '../../../commun/types'

/** Pour qui a tout perdu : son nom d'abord. */
export function Credits({ profil, perso, fermer }: { profil: Profil; perso: MonPersonnage | null; fermer(): void }): React.JSX.Element {
  const zone = useRef<HTMLElement>(null)
  useEffect(() => { zone.current?.focus() }, [])
  const bloc = (titre: string, ...l: string[]): React.JSX.Element => <section><h2>{titre}</h2>{l.map(x => <p key={x}>{x}</p>)}</section>
  return (
    <main className="generique defile" ref={zone} tabIndex={-1} aria-label="Crédits" onKeyDown={e => { if (e.key === 'Escape') fermer() }}>
      <div>
        <img className="logo" src={logo} alt="DestinEvent" />
        {bloc(perso?.nom || profil.pseudo, `interprété par ${profil.pseudo}`, perso?.boucle ? `${perso.boucle} boucle${perso.boucle > 1 ? 's' : ''} avant la fin` : 'merci d\'être venu')}
        {bloc('Un événement de', 'GimoveTv', 'pour le GEvent 2027')}
        {bloc('Musique du launcher', '« Cornfield Chase », Rafael Krux, CC0')}
        {bloc('Construit avec', 'Minecraft Java Edition', 'NeoForge', 'les auteurs des mods du pack')}
        {bloc('Et avec', 'toutes les personnes qui sont restées jusqu\'au bout')}
        <p className="accroche">Vous êtes déjà venus.</p>
        <button className="plein" onClick={fermer}>Retour</button>
      </div>
    </main>
  )
}