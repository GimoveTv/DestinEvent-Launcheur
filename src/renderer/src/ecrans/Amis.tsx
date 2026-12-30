import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ami, Amis as Liste, Geste, MessageAmi } from '../../../commun/types'
import { appeler, message } from '../pont'

export type EtatAmis = Liste | { panne: string } | null
interface Props { amis: EtatAmis; relire(): Promise<void> }

const PRESENCES = { 'en-jeu': 'En jeu', 'en-ligne': 'Dans le launcher', 'hors-ligne': 'Hors ligne' } as const
const RANG = { 'en-jeu': 0, 'en-ligne': 1, 'hors-ligne': 2 } as const
const quand = (s: number): string => {
  const d = new Date(s * 1000), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? h : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}, ${h}`
}

export function Amis({ amis, relire }: Props): React.JSX.Element {
  const [choisi, setChoisi] = useState<string | null>(null)
  const [pseudo, setPseudo] = useState('')
  const [info, setInfo] = useState('')
  useEffect(() => { void relire() }, [relire])
  const faire = async (f: () => Promise<string>): Promise<void> => { try { setInfo(await f()) } catch (e) { setInfo(message(e)) } finally { await relire() } }
  const ajouter = (p: string): void => void faire(async () => {
    const e = await appeler(window.destin.ajouterAmi(p)); setPseudo('')
    return e === 'ami' ? `${p} et toi êtes amis.` : `Demande envoyée à ${p}.`
  })
  const agir = (a: { uuid: string }, g: Geste, dit = ''): void => void faire(async () => { await appeler(window.destin.agirAmi(a.uuid, g)); if (g !== 'accepter' && a.uuid === choisi) setChoisi(null); return dit })

  if (amis === null) return <main className="page"><h1>Amis</h1><p className="vide">Chargement…</p></main>
  if ('panne' in amis) return <main className="page"><h1>Amis</h1><p className="vide">{amis.panne}</p><div className="boutons"><button onClick={() => void relire()}>Réessayer</button></div></main>
  const ami = amis.amis.find(a => a.uuid === choisi), tries = [...amis.amis].sort((a, b) => RANG[a.presence] - RANG[b.presence])
  return (
    <main className="page amis">
      <h1>Amis</h1>
      <div className="contenu">
        <div className="carnet defile">
          <form onSubmit={e => { e.preventDefault(); if (pseudo.trim()) ajouter(pseudo.trim()) }}><input aria-label="Pseudo Minecraft" placeholder="Pseudo Minecraft" maxLength={16} spellCheck={false} value={pseudo} onChange={e => setPseudo(e.target.value)} /><button className="plein" disabled={!pseudo.trim()}>Ajouter</button></form>
          <p className="aide" role="status">{info}</p>
          {amis.recues.length > 0 && <><h4>Demandes reçues</h4>{amis.recues.map(a => <div key={a.uuid} className="demande"><strong>{a.pseudo}</strong><span className="boutons"><button className="plein" onClick={() => agir(a, 'accepter', `${a.pseudo} et toi êtes amis.`)}>Accepter</button><button onClick={() => agir(a, 'retirer')}>Refuser</button><button className="lien" onClick={() => agir(a, 'bloquer', `${a.pseudo} est bloqué.`)}>Bloquer</button></span></div>)}</>}
          {tries.length ? tries.map(a => <button key={a.uuid} className="ami" aria-current={a.uuid === choisi} onClick={() => setChoisi(a.uuid)}><i className={a.presence} /><span><strong>{a.pseudo}</strong><small>{a.presence === 'hors-ligne' && a.vu ? `Vu ${quand(a.vu)}` : PRESENCES[a.presence]}</small></span>{a.nonLus > 0 && <b aria-label={`${a.nonLus} non lus`}>{a.nonLus}</b>}</button>)
            : <p className="vide">Personne pour l'instant. Ajoute quelqu'un par son pseudo Minecraft.</p>}
          {amis.envoyees.length > 0 && <><h4>En attente de réponse</h4>{amis.envoyees.map(a => <div key={a.uuid} className="demande"><span>{a.pseudo}</span><button className="lien" onClick={() => agir(a, 'retirer')}>Annuler</button></div>)}</>}
          {amis.recents.length > 0 && <><h4>Joueurs récents</h4>{amis.recents.map(a => <div key={a.uuid} className="demande"><span>{a.pseudo}<small>{quand(a.vu)}</small></span><button className="lien" onClick={() => ajouter(a.pseudo)}>Ajouter</button></div>)}</>}
          {amis.bloques.length > 0 && <><h4>Bloqués</h4>{amis.bloques.map(a => <div key={a.uuid} className="demande"><span>{a.pseudo}</span><button className="lien" onClick={() => agir(a, 'debloquer')}>Débloquer</button></div>)}</>}
        </div>
        {ami ? <Conversation key={ami.uuid} ami={ami} agir={agir} relire={relire} /> : <div className="conversation"><p className="vide">Choisis un ami pour lui écrire.</p></div>}
      </div>
    </main>
  )
}

function Conversation({ ami, agir, relire }: { ami: Ami; agir(a: Ami, g: Geste, dit?: string): void; relire(): Promise<void> }): React.JSX.Element {
  const [fil, setFil] = useState<MessageAmi[] | null>(null)
  const [texte, setTexte] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [sur, setSur] = useState<Geste | null>(null)
  const bas = useRef<HTMLDivElement>(null)
  const lire = useCallback(async () => { try { setFil(await appeler(window.destin.messages(ami.uuid))); setErreur('') } catch (e) { setErreur(message(e)) } }, [ami.uuid])
  useEffect(() => { void lire().then(relire); const h = setInterval(() => void lire(), 5000); return () => clearInterval(h) }, [lire, relire])
  const dernier = fil?.at(-1)?.id
  useEffect(() => { bas.current?.scrollIntoView() }, [dernier])
  const envoyer = async (): Promise<void> => {
    if (!texte.trim() || envoi) return
    setEnvoi(true)
    try { const m = await appeler(window.destin.envoyerMessage(ami.uuid, texte)); setFil(f => [...(f ?? []).filter(x => x.id !== m.id), m]); setTexte(''); setErreur('') } catch (e) { setErreur(message(e)) } finally { setEnvoi(false) }
  }
  const geste = (g: Geste, nom: string, dit: string): React.JSX.Element => <button className="lien" onBlur={() => setSur(null)} onClick={() => { if (sur === g) agir(ami, g, dit); else setSur(g) }}>{sur === g ? 'Confirmer ?' : nom}</button>
  const vu = fil?.findLast(m => m.moi && m.lu)?.id
  return (
    <div className="conversation">
      <header><h3>{ami.pseudo}</h3><span>{PRESENCES[ami.presence]}</span>{geste('retirer', 'Retirer', `${ami.pseudo} n'est plus dans tes amis.`)}{geste('bloquer', 'Bloquer', `${ami.pseudo} est bloqué.`)}</header>
      <div className="fil-messages defile" tabIndex={0} aria-live="polite">
        {fil === null ? <p className="vide">{erreur ? '' : 'Chargement…'}</p> : fil.length === 0 ? <p className="vide">Aucun message.</p> : fil.map(m => <div key={m.id} className={m.moi ? 'message moi' : 'message'}><p>{m.texte}</p><small>{quand(m.date)}{m.id === vu ? ' · lu' : ''}</small></div>)}
        <div ref={bas} />
      </div>
      {erreur && <p className="aide" role="alert">{erreur}</p>}
      <form onSubmit={e => { e.preventDefault(); void envoyer() }}><input aria-label={`Message pour ${ami.pseudo}`} placeholder="Écrire un message" maxLength={500} value={texte} onChange={e => setTexte(e.target.value)} autoFocus /><button className="plein" disabled={!texte.trim() || envoi}>Envoyer</button></form>
    </div>
  )
}
