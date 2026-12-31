import { useEffect, useRef, useState } from 'react'
import type { Profil } from '../../../commun/types'
import { sansFauxChapeau } from './Skin'

/** Position de chaque face de la tête dans un skin de 64 pixels ; la seconde couche est 32 pixels à droite. */
const FACES: [string, number, number][] = [['face', 8, 8], ['droite', 0, 8], ['gauche', 16, 8], ['arriere', 24, 8], ['dessus', 8, 0], ['dessous', 16, 0]]

/** Tête du joueur en 3D, qui suit la souris du regard. */
export function Tete({ profil, anime }: { profil: Profil; anime: boolean }): React.JSX.Element {
  const cube = useRef<HTMLDivElement>(null)
  const [skin, setSkin] = useState(profil.skin)
  useEffect(() => {
    let vivant = true
    setSkin(profil.skin)
    if (profil.skin) sansFauxChapeau(profil.skin).then(s => { if (vivant) setSkin(s) }).catch(() => {})
    return () => { vivant = false }
  }, [profil.skin])
  useEffect(() => {
    if (!anime) return
    const suivre = (e: MouseEvent): void => {
      const r = cube.current?.getBoundingClientRect(); if (!r) return
      const x = (e.clientX - r.left) / innerWidth, y = (e.clientY - r.top) / innerHeight
      cube.current!.style.transform = `rotateX(${(-y * 40).toFixed(1)}deg) rotateY(${(x * 70).toFixed(1)}deg)`
    }
    addEventListener('mousemove', suivre)
    return () => removeEventListener('mousemove', suivre)
  }, [anime])
  return (
    <div className="tete" aria-hidden="true">
      <div className={`cube ${skin ? '' : 'sans-skin'}`} ref={cube}>
        {FACES.map(([nom, x, y]) => <i key={nom} className={nom} style={skin ? { backgroundImage: `url(${skin}), url(${skin})`, backgroundPosition: `calc(var(--p) * -${x + 32}) calc(var(--p) * -${y}), calc(var(--p) * -${x}) calc(var(--p) * -${y})` } : undefined} />)}
      </div>
    </div>
  )
}