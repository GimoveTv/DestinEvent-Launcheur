import { useEffect, useMemo, useRef, useState } from 'react'
import { pourLeDirect } from '../../../commun/masque'
import { appeler, message } from '../pont'

const GRAVE = /erreur|error|exception|fatal|échou|crash/i, DOUTE = /warn|attention|annulé/i

/** Journal du launcher et du jeu : tout, ou seulement ce qui ne va pas, avec recherche. */
export function Journal({ lignes, streamer, suivre: suivreTicket }: { lignes: string[]; streamer: boolean; /** Ouvre le ticket créé par l'envoi. */ suivre(id: number): void }): React.JSX.Element {
  const zone = useRef<HTMLDivElement>(null), suivre = useRef(true)
  const [copie, setCopie] = useState(''), [erreurs, setErreurs] = useState(false), [mot, setMot] = useState('')
  const vues = useMemo(() => { const m = mot.trim().toLowerCase(); return lignes.filter(l => (!erreurs || GRAVE.test(l)) && (!m || l.toLowerCase().includes(m))).slice(-600).map(l => streamer ? pourLeDirect(l) : l) }, [lignes, erreurs, mot, streamer])
  useEffect(() => { if (suivre.current && zone.current) zone.current.scrollTop = zone.current.scrollHeight }, [vues])
  const copier = (): void => { void appeler(window.destin.copierJournal()).then(() => 'Copié').catch(message).then(t => { setCopie(t); setTimeout(() => setCopie(''), 2000) }) }
  const [envoi, setEnvoi] = useState<'' | 'cours' | number>(''), [refus, setRefus] = useState('')
  const envoyer = (): void => {
    setRefus(''); setEnvoi('cours')
    void appeler(window.destin.envoyerJournal(false)).then(setEnvoi).catch(e => { setEnvoi(''); setRefus(message(e)) })
  }
  return (
    <main className="page logs">
      <header>
        <h1>Logs</h1>
        <input type="search" id="recherche-logs" aria-label="Chercher dans les logs" placeholder="Chercher" value={mot} onChange={e => setMot(e.target.value)} />
        <label className="bascule"><input type="checkbox" checked={erreurs} onChange={e => setErreurs(e.target.checked)} /><i />Erreurs seulement</label>
        <button onClick={copier}>{copie || 'Copier'}</button>
        {typeof envoi === 'number' ? <button className="plein" onClick={() => suivreTicket(envoi)}>Suivre la réponse</button> : <button className="plein" disabled={envoi === 'cours'} onClick={envoyer}>{envoi ? 'Envoi…' : 'Envoyer au staff'}</button>}
      </header>
      <p className="aide logs-aide" role="status">{refus || (typeof envoi === 'number' ? `Le staff a reçu tes logs (ticket n° ${envoi}). Sa réponse arrivera dans Support.` : 'Envoyer transmet ces logs au staff avec ton pseudo. Jetons, mots de passe, adresses IP, e-mails, nom Windows et discussions en sont retirés.')}</p>
      <div className="journal defile" ref={zone} tabIndex={0} onScroll={e => { const z = e.currentTarget; suivre.current = z.scrollHeight - z.scrollTop - z.clientHeight < 40 }}>
        {vues.length ? vues.map((l, i) => <p key={i} className={GRAVE.test(l) ? 'grave' : DOUTE.test(l) ? 'doute' : ''}>{l}</p>) : <p>Aucune ligne ne correspond.</p>}
      </div>
    </main>
  )
}
