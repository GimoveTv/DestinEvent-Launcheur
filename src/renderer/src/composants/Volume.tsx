import { useEffect, useRef, useState } from 'react'
import { Icone } from './Icone'

interface Props { sons: boolean; volume: number; changer(sons: boolean, volume: number): void }

/** Bouton du son. Un clic coupe ou rétablit ; au survol ou au clavier, un curseur règle le volume. */
export function Volume({ sons, volume, changer }: Props): React.JSX.Element {
  const [ouvert, setOuvert] = useState(false)
  const boite = useRef<HTMLDivElement>(null), minuteur = useRef(0), glisse = useRef(false)
  useEffect(() => () => clearTimeout(minuteur.current), [])
  const ouvrir = (): void => { clearTimeout(minuteur.current); setOuvert(true) }
  // Un court délai laisse le temps d'aller du bouton au curseur.
  const fermer = (): void => {
    clearTimeout(minuteur.current)
    minuteur.current = window.setTimeout(() => { if (!glisse.current && !boite.current?.matches(':hover') && !boite.current?.querySelector(':focus-visible')) setOuvert(false) }, 350)
  }
  const niveau = sons ? volume : 0, muet = niveau === 0
  // Le niveau d'avant la coupure reste dans les réglages : il revient tel quel.
  const basculer = (): void => muet ? changer(true, volume || 50) : changer(false, volume)
  return (
    <div className="son" ref={boite} onMouseEnter={ouvrir} onMouseLeave={fermer} onFocus={ouvrir} onBlur={fermer} onKeyDown={e => { if (e.key === 'Escape') { clearTimeout(minuteur.current); setOuvert(false) } }}>
      <button aria-pressed={!muet} aria-label={muet ? 'Activer le son' : 'Couper le son'} onClick={basculer}><Icone nom={muet ? 'muet' : niveau < 40 ? 'sonBas' : 'son'} /></button>
      <div className={`reglette ${ouvert ? 'ouverte' : ''}`} inert={!ouvert}>
        <input type="range" aria-label="Volume du launcher" min={0} max={100} step={1} value={niveau} style={{ '--rempli': `${niveau}%` } as React.CSSProperties}
          onPointerDown={() => { glisse.current = true; addEventListener('pointerup', () => { glisse.current = false; fermer() }, { once: true }) }}
          onChange={e => { const v = Number(e.target.value); changer(v > 0, v || volume) }} />
        <output>{niveau} %</output>
      </div>
    </div>
  )
}
