import { useEffect, useState } from 'react'
import type { Decompte as Cible } from '../../../commun/types'
import { JeuPret } from '../composants/JeuPret'
import { sons } from '../sons'

const deux = (n: number): string => String(n).padStart(2, '0')

/** Remplace l'accueil quand une session approche. La fin est la même seconde pour tout le monde. */
export function Decompte({ cible, occupe, surErreur }: { cible: Cible; occupe: boolean; surErreur(t: string): void }): React.JSX.Element {
  const [, setTour] = useState(0), reste = Math.max(0, Math.ceil((cible.fin - Date.now()) / 1000))
  useEffect(() => {
    let h = 0
    const suivre = (): void => { setTour(n => n + 1); const r = cible.fin - Date.now(); if (r > 0) h = window.setTimeout(suivre, r % 1000 || 1000) }
    suivre()
    return () => clearTimeout(h)
  }, [cible.fin])
  // Un battement par seconde, puis de plus en plus serré pendant la dernière minute.
  useEffect(() => {
    let h = 0
    const battre = (): void => {
      const r = cible.fin - Date.now()
      if (r <= 0) return
      sons.tic(Math.max(0, 1 - r / 60000))
      h = window.setTimeout(battre, r > 60000 ? r % 1000 || 1000 : 220 + 780 * (r / 60000))
    }
    battre()
    return () => clearTimeout(h)
  }, [cible.fin])
  const h = Math.floor(reste / 3600), chiffres = [...(h ? [deux(h)] : []), deux(Math.floor(reste / 60) % 60), deux(reste % 60)]
  const parle = h ? `${h} h ${Math.floor(reste / 60) % 60} min` : reste >= 60 ? `${Math.floor(reste / 60)} min` : `${reste} s`
  return (
    <main className={`grand-decompte ${reste <= 60 ? 'presque' : ''}`}>
      <h1>{reste ? cible.titre : 'Les portes sont ouvertes'}</h1>
      <div className="cadran" role="timer" aria-label={parle}>{chiffres.map((c, i) => <span key={chiffres.length - i} aria-hidden="true">{[...c].map((x, j) => <b key={j}>{x}</b>)}</span>)}</div>
      <p className="phrase">{reste ? cible.texte || 'Restez où vous êtes.' : 'On vous attend à l\'intérieur.'}</p>
      <div className="avant-porte"><JeuPret occupe={occupe} surErreur={surErreur} /></div>
    </main>
  )
}