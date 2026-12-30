import { useEffect, useMemo, useRef, useState } from 'react'
import { appeler, message } from '../pont'

const GRAVE = /erreur|error|exception|fatal|échou|crash/i, DOUTE = /warn|attention|annulé/i

/** Journal du launcher et du jeu : tout, ou seulement ce qui ne va pas, avec recherche. */
export function Journal({ lignes }: { lignes: string[] }): React.JSX.Element {
  const zone = useRef<HTMLDivElement>(null), suivre = useRef(true)
  const [copie, setCopie] = useState(''), [erreurs, setErreurs] = useState(false), [mot, setMot] = useState('')
  const vues = useMemo(() => { const m = mot.trim().toLowerCase(); return lignes.filter(l => (!erreurs || GRAVE.test(l)) && (!m || l.toLowerCase().includes(m))).slice(-600) }, [lignes, erreurs, mot])
  useEffect(() => { if (suivre.current && zone.current) zone.current.scrollTop = zone.current.scrollHeight }, [vues])
  const copier = (): void => { void appeler(window.destin.copierJournal()).then(() => 'Copié').catch(message).then(t => { setCopie(t); setTimeout(() => setCopie(''), 2000) }) }
  return (
    <main className="page logs">
      <header>
        <h1>Logs</h1>
        <input type="search" id="recherche-logs" aria-label="Chercher dans les logs" placeholder="Chercher" value={mot} onChange={e => setMot(e.target.value)} />
        <label className="bascule"><input type="checkbox" checked={erreurs} onChange={e => setErreurs(e.target.checked)} /><i />Erreurs seulement</label>
        <button className="plein" onClick={copier}>{copie || 'Copier les logs'}</button>
      </header>
      <div className="journal defile" ref={zone} tabIndex={0} onScroll={e => { const z = e.currentTarget; suivre.current = z.scrollHeight - z.scrollTop - z.clientHeight < 40 }}>
        {vues.length ? vues.map((l, i) => <p key={i} className={GRAVE.test(l) ? 'grave' : DOUTE.test(l) ? 'doute' : ''}>{l}</p>) : <p>Aucune ligne ne correspond.</p>}
      </div>
    </main>
  )
}
