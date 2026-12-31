import { useCallback, useEffect, useRef, useState } from 'react'
import type { Capture } from '../../../commun/types'
import { Icone } from '../composants/Icone'
import { appeler, message } from '../pont'

const memoire = new Map<string, string>()
const quand = (ms: number): string => new Date(ms).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/** Une image n'est lue que lorsqu'elle arrive à l'écran. */
function Vignette({ c, ouvrir }: { c: Capture; ouvrir(): void }): React.JSX.Element {
  const cle = `${c.nom}|${c.date}`, [src, setSrc] = useState(memoire.get(cle) ?? ''), bouton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (src || !bouton.current) return
    let vivant = true
    const o = new IntersectionObserver(l => {
      if (!l.some(e => e.isIntersecting)) return
      o.disconnect()
      void appeler(window.destin.imageCapture(c.nom, false)).then(i => { memoire.set(cle, i); if (vivant) setSrc(i) }).catch(() => {})
    }, { rootMargin: '200px' })
    o.observe(bouton.current)
    return () => { vivant = false; o.disconnect() }
  }, [c.nom, cle, src])
  return <button ref={bouton} className="vignette" onClick={ouvrir} aria-label={`Voir la capture du ${quand(c.date)}`}>{src ? <img src={src} alt="" /> : <i />}<span>{quand(c.date)}</span></button>
}

export function Captures(): React.JSX.Element {
  const [liste, setListe] = useState<Capture[] | null>(null), [vue, setVue] = useState<number | null>(null), [grande, setGrande] = useState(''), [info, setInfo] = useState('')
  const boite = useRef<HTMLDialogElement>(null)
  const lire = useCallback(() => { void appeler(window.destin.captures()).then(setListe).catch(e => { setListe([]); setInfo(message(e)) }) }, [])
  useEffect(() => { lire(); addEventListener('focus', lire); return () => removeEventListener('focus', lire) }, [lire])
  const c = vue === null ? undefined : liste?.[vue], nom = c?.nom
  useEffect(() => {
    if (!nom) return
    let vivant = true
    setGrande(''); setInfo('')
    boite.current?.showModal()
    void appeler(window.destin.imageCapture(nom, true)).then(i => { if (vivant) setGrande(i) }).catch(e => { if (vivant) setInfo(message(e)) })
    return () => { vivant = false }
  }, [nom])
  const aller = (n: number): void => { if (vue !== null && liste?.[vue + n]) setVue(vue + n) }
  const copier = (): void => { if (nom) void appeler(window.destin.copierCapture(nom)).then(() => setInfo('Copiée. Colle-la où tu veux avec Ctrl + V.')).catch(e => setInfo(message(e))) }
  return (
    <main className="page album">
      <header><h1>Captures</h1><button onClick={() => void window.destin.montrerCaptures(null)}>Ouvrir le dossier</button></header>
      {liste === null ? <p className="vide">Chargement…</p> : !liste.length ? <p className="vide">Aucune capture. En jeu, appuie sur F2 : l'image arrive ici toute seule.</p>
        : <div className="planche defile" tabIndex={0}>{liste.map((x, i) => <Vignette key={x.nom} c={x} ouvrir={() => setVue(i)} />)}</div>}
      {c && <dialog ref={boite} className="visionneuse" aria-label={`Capture du ${quand(c.date)}`} onClose={() => setVue(null)} onClick={e => { if (e.target === e.currentTarget) boite.current?.close() }}
        onKeyDown={e => { if (e.key === 'ArrowLeft') aller(-1); if (e.key === 'ArrowRight') aller(1) }}>
        <div>
          <div className="ecran-capture">{grande && <img src={grande} alt={`Capture du ${quand(c.date)}`} />}</div>
          <footer>
            <p>{info || quand(c.date)}</p>
            <button disabled={!vue} onClick={() => aller(-1)}>Précédente</button><button disabled={vue === (liste?.length ?? 0) - 1} onClick={() => aller(1)}>Suivante</button>
            <button onClick={() => void window.destin.montrerCaptures(c.nom)}>Montrer le fichier</button><button className="plein" onClick={copier}>Copier l'image</button>
          </footer>
          <button className="croix" aria-label="Fermer la capture" onClick={() => boite.current?.close()}><Icone nom="fermer" /></button>
        </div>
      </dialog>}
    </main>
  )
}