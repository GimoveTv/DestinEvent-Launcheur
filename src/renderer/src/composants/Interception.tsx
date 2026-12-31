import { useEffect, useMemo, useState } from 'react'
import type { Signal } from '../../../commun/types'
import { sons } from '../sons'
import { Icone } from './Icone'

const TITRES = { glitch: '', radio: 'Transmission reçue', avis: 'Avis de recherche', code: 'Message codé' } as const
const SIGNES = 'ΛΞΣΨΩ#%&/=+*?<>0123456789'
/** Le temps de lire, puis un peu plus. */
const tenue = (s: Signal): number => s.genre === 'glitch' ? s.texte ? 5000 : 1800 : 9000 + (s.titre.length + s.texte.length) * 75

/** Une interférence décidée par le staff. Elle passe toute seule, et n'empêche jamais de cliquer ailleurs. */
export function Interception({ signal: s, anime, fini }: { signal: Signal; anime: boolean; fini(): void }): React.JSX.Element {
  const [n, setN] = useState(anime ? 0 : s.texte.length)
  const brouillage = useMemo(() => [...s.texte].map((c, i) => /\s/.test(c) ? c : SIGNES[(i * 7 + s.texte.length) % SIGNES.length]!), [s.texte])
  useEffect(() => { const h = setTimeout(fini, tenue(s)); return () => clearTimeout(h) }, [s, fini])
  useEffect(() => { if (s.genre === 'glitch') sons.gresiller(0.5); else if (s.genre !== 'avis') sons.gresiller(Math.min(5, 1.2 + s.texte.length * 0.03)) }, [s])
  useEffect(() => {
    if (!anime || s.genre === 'avis' || s.genre === 'glitch') { setN(s.texte.length); return }
    const h = setInterval(() => setN(x => { if (x >= s.texte.length) clearInterval(h); return x + 1 }), s.genre === 'code' ? 70 : 38)
    return () => clearInterval(h)
  }, [s, anime])
  const texte = s.genre === 'code' ? s.texte.slice(0, n) + brouillage.slice(n).join('') : s.texte.slice(0, n)
  return (
    <div className={`interception sur-${s.genre}`} role="status" aria-live="polite">
      {(s.genre === 'glitch' || s.genre === 'radio') && <div className="parasites" aria-hidden="true"><i /><i /><i /></div>}
      {(s.genre !== 'glitch' || s.texte) && <div className="cadre-signal">
        {TITRES[s.genre] && <h2>{TITRES[s.genre]}</h2>}
        {s.titre && <strong>{s.titre}</strong>}
        {/* Le lecteur d'écran reçoit le texte entier d'un coup. */}
        <p aria-hidden="true">{texte}{s.genre === 'radio' && n < s.texte.length && <i className="curseur" />}</p><p className="pour-lecteur">{s.texte}</p>
        <button className="fermer-signal" aria-label="Fermer le message" onClick={fini}><Icone nom="fermer" /></button>
      </div>}
    </div>
  )
}