import { useEffect, useMemo, useRef, useState } from 'react'
import { appeler, message } from '../pont'

const GRAVE = /erreur|error|exception|fatal|échou|crash/i, DOUTE = /warn|attention|annulé/i

/** Tiroir des logs : tout, ou seulement ce qui ne va pas, avec recherche. */
export function Logs({ lignes, fermer }: { lignes: string[]; fermer(): void }): React.JSX.Element {
  const zone = useRef<HTMLDivElement>(null), suivre = useRef(true)
  const [copie, setCopie] = useState(''), [erreurs, setErreurs] = useState(false), [mot, setMot] = useState('')
  const vues = useMemo(() => { const m = mot.trim().toLowerCase(); return lignes.filter(l => (!erreurs || GRAVE.test(l)) && (!m || l.toLowerCase().includes(m))).slice(-600) }, [lignes, erreurs, mot])
  useEffect(() => { if (suivre.current && zone.current) zone.current.scrollTop = zone.current.scrollHeight }, [vues])
  useEffect(() => { const f = (e: KeyboardEvent): void => { if (e.key === 'Escape') fermer() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [fermer])
  const copier = (): void => { void appeler(window.destin.copierJournal()).then(() => 'Copié').catch(message).then(t => { setCopie(t); setTimeout(() => setCopie(''), 2000) }) }
  return (
    <section className="logs verre" aria-label="Logs">
      <header>
        <h2>Logs</h2>
        <input type="search" id="recherche-logs" aria-label="Chercher dans les logs" placeholder="Chercher" value={mot} onChange={e => setMot(e.target.value)} />
        <label className="bascule"><input type="checkbox" checked={erreurs} onChange={e => setErreurs(e.target.checked)} /><i />Erreurs seulement</label>
        <button className="plein" onClick={copier}>{copie || 'Copier les logs'}</button>
        <button className="icone" aria-label="Fermer les logs" onClick={fermer}><svg viewBox="0 0 16 16"><path className="trait" d="M4 4l8 8M12 4l-8 8" /></svg></button>
      </header>
      <div className="journal" ref={zone} tabIndex={0} onScroll={e => { const z = e.currentTarget; suivre.current = z.scrollHeight - z.scrollTop - z.clientHeight < 40 }}>
        {vues.length ? vues.map((l, i) => <p key={i} className={GRAVE.test(l) ? 'grave' : DOUTE.test(l) ? 'doute' : ''}>{l}</p>) : <p>Aucune ligne ne correspond.</p>}
      </div>
    </section>
  )
}
