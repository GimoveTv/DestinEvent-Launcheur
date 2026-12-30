import { useEffect, useRef, useState } from 'react'
import { appeler } from '../pont'

export function Logs({ lignes, fermer }: { lignes: string[]; fermer(): void }): React.JSX.Element {
  const zone = useRef<HTMLPreElement>(null), suivre = useRef(true)
  const [copie, setCopie] = useState(false)
  useEffect(() => { if (suivre.current && zone.current) zone.current.scrollTop = zone.current.scrollHeight }, [lignes])
  useEffect(() => { const f = (e: KeyboardEvent): void => { if (e.key === 'Escape') fermer() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [fermer])
  return (
    <section className="logs" aria-label="Logs">
      <header><h2>Logs</h2><button onClick={() => void appeler(window.destin.copierJournal()).then(() => { setCopie(true); setTimeout(() => setCopie(false), 2000) })}>{copie ? 'Copié' : 'Copier les logs'}</button><button className="icone" aria-label="Fermer les logs" onClick={fermer}>✕</button></header>
      <pre ref={zone} tabIndex={0} onScroll={e => { const z = e.currentTarget; suivre.current = z.scrollHeight - z.scrollTop - z.clientHeight < 40 }}>{lignes.slice(-800).join('\n')}</pre>
    </section>
  )
}