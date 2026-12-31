import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ami, Amis as Liste, Geste, MessageAmi } from '../../../commun/types'
import { Icone } from '../composants/Icone'
import { Frimousse } from '../composants/Skin'
import { appeler, message } from '../pont'
import { Fiche, type Quidam } from './Fiche'

export type EtatAmis = Liste | { panne: string } | null
interface Props { amis: EtatAmis; anime: boolean; streamer: boolean; relire(): Promise<void>; modifier(f: (a: Liste) => Liste): void }

const PRESENCES = { 'en-jeu': 'En jeu', 'en-ligne': 'Dans le launcher', 'hors-ligne': 'Hors ligne' } as const
/** Un clic, et l'ami reçoit une notification s'il a le launcher ouvert. */
const APPELS = ['On se retrouve au bus', 'Rejoins-moi', 'J\'arrive']
const RANG = { 'en-jeu': 0, 'en-ligne': 1, 'hors-ligne': 2 } as const
const quand = (s: number): string => {
  const d = new Date(s * 1000), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? h : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}, ${h}`
}

/** Fait tout de suite à l'écran ce que le site va confirmer. */
export function appliquer(l: Liste, uuid: string, g: Geste): Liste {
  const a = [...l.amis, ...l.recues, ...l.envoyees, ...l.bloques].find(x => x.uuid === uuid), sans = (x: Ami[]): Ami[] => x.filter(y => y.uuid !== uuid)
  const r = { ...l, amis: sans(l.amis), recues: sans(l.recues), envoyees: sans(l.envoyees), bloques: g === 'retirer' ? l.bloques : sans(l.bloques) }
  if (a && g === 'accepter') r.amis = [...r.amis, a]
  if (a && g === 'bloquer') r.bloques = [...r.bloques, a]
  return r
}
const etatDe = (q: Quidam): string => q.presence && q.presence !== 'hors-ligne' ? PRESENCES[q.presence] : q.vu ? `Vu ${quand(q.vu)}` : PRESENCES['hors-ligne']

/** Tête, pseudo et présence : un clic ouvre le profil. */
function Personne({ qui, ouvrir }: { qui: Quidam; ouvrir(q: Quidam): void }): React.JSX.Element {
  return <button className="personne" title={`Voir le profil de ${qui.pseudo}`} onClick={() => ouvrir(qui)}><span className={`medaillon est-${qui.presence ?? 'inconnu'}`}><Frimousse uuid={qui.uuid} /></span><span><strong>{qui.pseudo}</strong><small>{etatDe(qui)}</small></span></button>
}

export function Amis({ amis, anime, streamer, relire, modifier }: Props): React.JSX.Element {
  const [onglet, setOnglet] = useState<'amis' | 'demandes'>(() => amis && 'amis' in amis && amis.recues.length ? 'demandes' : 'amis')
  const [choisi, setChoisi] = useState<string | null>(null)
  const [fiche, setFiche] = useState<Quidam | null>(null)
  const [pseudo, setPseudo] = useState('')
  const [info, setInfo] = useState('')
  useEffect(() => { void relire() }, [relire])
  const faire = async (f: () => Promise<string>): Promise<void> => { try { setInfo(await f()) } catch (e) { setInfo(message(e)) } finally { await relire() } }
  const ajouter = (p: string): void => void faire(async () => {
    const e = await appeler(window.destin.ajouterAmi(p)); setPseudo('')
    return e === 'ami' ? `${p} et toi êtes amis.` : `Demande envoyée à ${p}.`
  })
  const agir = (a: { uuid: string; pseudo: string }, g: Geste, dit = g === 'accepter' ? `${a.pseudo} et toi êtes amis.` : ''): void => void faire(async () => {
    modifier(l => appliquer(l, a.uuid, g))
    if (g !== 'accepter' && a.uuid === choisi) setChoisi(null)
    await appeler(window.destin.agirAmi(a.uuid, g))
    return dit
  })
  const ouvrir = (q: Quidam): void => { setInfo(''); setFiche(q) }

  if (amis === null) return <main className="page"><h1>Amis</h1><p className="vide">Chargement…</p></main>
  if ('panne' in amis) return <main className="page"><h1>Amis</h1><p className="vide">{amis.panne}</p><div className="boutons"><button onClick={() => void relire()}>Réessayer</button></div></main>
  const ami = amis.amis.find(a => a.uuid === choisi), tries = [...amis.amis].sort((a, b) => RANG[a.presence] - RANG[b.presence]), n = amis.recues.length
  const qui = fiche && ([...amis.amis, ...amis.recues, ...amis.envoyees, ...amis.bloques, ...amis.recents].find(a => a.uuid === fiche.uuid) ?? fiche)
  return (
    <main className="page amis">
      <h1>Amis</h1>
      <div className="contenu">
        <div className="carnet">
          <div className="onglets">
            <button aria-pressed={onglet === 'amis'} onClick={() => setOnglet('amis')}>Amis</button>
            <button aria-pressed={onglet === 'demandes'} onClick={() => setOnglet('demandes')}>Demandes{n > 0 && <b aria-label={`${n} reçue${n > 1 ? 's' : ''}`}>{Math.min(n, 99)}</b>}</button>
          </div>
          <form onSubmit={e => { e.preventDefault(); if (pseudo.trim()) ajouter(pseudo.trim()) }}><input aria-label="Pseudo Minecraft" placeholder="Pseudo Minecraft" maxLength={16} spellCheck={false} value={pseudo} onChange={e => setPseudo(e.target.value)} /><button className="plein" disabled={!pseudo.trim()}>Ajouter</button></form>
          <p className="aide" role="status">{fiche ? '' : info}</p>
          <div className="defile">
            {onglet === 'demandes' ? <>
              {n ? amis.recues.map(a => <div key={a.uuid} className="demande recue"><Personne qui={a} ouvrir={ouvrir} /><span className="boutons"><button className="plein" onClick={() => agir(a, 'accepter')}>Accepter</button><button onClick={() => agir(a, 'retirer')}>Refuser</button><button className="lien" onClick={() => agir(a, 'bloquer', `${a.pseudo} est bloqué.`)}>Bloquer</button></span></div>)
                : <p className="vide">Aucune demande reçue.</p>}
              {amis.envoyees.length > 0 && <><h4>Demandes envoyées</h4>{amis.envoyees.map(a => <div key={a.uuid} className="demande"><Personne qui={a} ouvrir={ouvrir} /><button className="lien" onClick={() => agir(a, 'retirer')}>Annuler</button></div>)}</>}
            </> : <>
              {tries.length ? tries.map(a => <div key={a.uuid} className="ami" aria-current={a.uuid === choisi}><Personne qui={a} ouvrir={ouvrir} /><button className="ecrire" aria-label={`Écrire à ${a.pseudo}${a.nonLus ? `, ${a.nonLus} non lus` : ''}`} title="Écrire" onClick={() => setChoisi(a.uuid)}><Icone nom="amis" />{a.nonLus > 0 && a.uuid !== choisi && <b>{Math.min(a.nonLus, 99)}</b>}</button></div>)
                : <p className="vide">Personne pour l'instant. Ajoute quelqu'un par son pseudo Minecraft.</p>}
              {amis.recents.length > 0 && <><h4>Derniers joueurs connectés</h4>{amis.recents.map(a => <div key={a.uuid} className="demande"><Personne qui={a} ouvrir={ouvrir} /><button className="lien" onClick={() => ajouter(a.pseudo)}>Ajouter</button></div>)}</>}
              {amis.bloques.length > 0 && <><h4>Bloqués</h4>{amis.bloques.map(a => <div key={a.uuid} className="demande"><Personne qui={a} ouvrir={ouvrir} /><button className="lien" onClick={() => agir(a, 'debloquer')}>Débloquer</button></div>)}</>}
            </>}
          </div>
        </div>
        {ami ? <Conversation key={ami.uuid} ami={ami} streamer={streamer} agir={agir} relire={relire} ouvrir={ouvrir} /> : <div className="conversation"><p className="vide">Clique sur la bulle d'un ami pour lui écrire, ou sur sa tête pour voir son profil.</p></div>}
      </div>
      {qui && <Fiche qui={qui} amis={amis} anime={anime} info={info} etat={qui.presence === 'hors-ligne' && qui.vu ? `Hors ligne, vu ${quand(qui.vu)}` : etatDe(qui)} agir={agir} ajouter={ajouter} ecrire={u => { setOnglet('amis'); setChoisi(u); setFiche(null) }} fermer={() => { setFiche(null); setInfo('') }} />}
    </main>
  )
}

function Conversation({ ami, streamer, agir, relire, ouvrir }: { ami: Ami; streamer: boolean; agir(a: Ami, g: Geste, dit?: string): void; relire(): Promise<void>; ouvrir(q: Quidam): void }): React.JSX.Element {
  const [fil, setFil] = useState<MessageAmi[] | null>(null)
  const [texte, setTexte] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [montre, setMontre] = useState(false), cache = streamer && !montre
  const [sur, setSur] = useState<Geste | null>(null)
  const bas = useRef<HTMLDivElement>(null)
  const lire = useCallback(async () => { try { setFil(await appeler(window.destin.messages(ami.uuid))); setErreur('') } catch (e) { setErreur(message(e)) } }, [ami.uuid])
  useEffect(() => { void lire().then(relire); const h = setInterval(() => void lire(), 5000); return () => clearInterval(h) }, [lire, relire])
  const dernier = fil?.at(-1)?.id
  useEffect(() => { bas.current?.scrollIntoView() }, [dernier])
  const envoyer = async (dit = texte): Promise<void> => {
    if (!dit.trim() || envoi) return
    setEnvoi(true)
    try { const m = await appeler(window.destin.envoyerMessage(ami.uuid, dit)); setFil(f => [...(f ?? []).filter(x => x.id !== m.id), m]); if (dit === texte) setTexte(''); setErreur('') } catch (e) { setErreur(message(e)) } finally { setEnvoi(false) }
  }
  const geste = (g: Geste, nom: string, dit: string): React.JSX.Element => <button className="lien" onBlur={() => setSur(null)} onClick={() => { if (sur === g) agir(ami, g, dit); else setSur(g) }}>{sur === g ? 'Confirmer ?' : nom}</button>
  const vu = fil?.findLast(m => m.moi && m.lu)?.id
  return (
    <div className="conversation">
      <header><Personne qui={ami} ouvrir={ouvrir} />{geste('retirer', 'Retirer', `${ami.pseudo} n'est plus dans tes amis.`)}{geste('bloquer', 'Bloquer', `${ami.pseudo} est bloqué.`)}</header>
      <div className="fil-messages defile" tabIndex={0} aria-live="polite">
        {cache ? <div className="vide"><p>Mode streamer : tes messages sont cachés.</p><button onClick={() => setMontre(true)}>Afficher quand même</button></div> : fil === null ? <p className="vide">{erreur ? '' : 'Chargement…'}</p> : fil.length === 0 ? <p className="vide">Aucun message.</p> : fil.map(m => <div key={m.id} className={m.moi ? 'message moi' : 'message'}>{!m.moi && <Frimousse uuid={ami.uuid} />}<p>{m.texte}</p><small>{quand(m.date)}{m.id === vu ? ' · lu' : ''}</small></div>)}
        <div ref={bas} />
      </div>
      {erreur && <p className="aide" role="alert">{erreur}</p>}
      <div className="appels" role="group" aria-label={`Prévenir ${ami.pseudo}`}>{APPELS.map(a => <button key={a} disabled={envoi} onClick={() => void envoyer(a)}>{a}</button>)}</div>
      <form onSubmit={e => { e.preventDefault(); void envoyer() }}><input aria-label={`Message pour ${ami.pseudo}`} placeholder="Écrire un message" maxLength={500} value={texte} onChange={e => setTexte(e.target.value)} autoFocus /><button className="plein" disabled={!texte.trim() || envoi}>Envoyer</button></form>
    </div>
  )
}
