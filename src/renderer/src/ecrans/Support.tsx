import { useCallback, useEffect, useRef, useState } from 'react'
import { CATEGORIES, type Categorie, type FilTicket, type Joint, type StatutTicket, type Ticket } from '../../../commun/types'
import { Explorateur } from '../composants/Explorateur'
import { Icone } from '../composants/Icone'
import { poids } from '../format'
import { appeler, message } from '../pont'

export type EtatTickets = Ticket[] | { panne: string } | null
interface Props { tickets: EtatTickets; streamer: boolean; /** Change quand le staff touche à un ticket. */ tour: string; choisi: number | null; choisir(id: number | null): void; relire(): Promise<void> }

const STATUTS: Record<StatutTicket, string> = { ouvert: 'Ouvert', attente: 'En attente', repondu: 'Répondu', ferme: 'Fermé' }
const nomCategorie = (c: Ticket['categorie']): string => c === 'logs' ? 'Envoi de logs' : CATEGORIES[c]
const quand = (s: number): string => new Date(s * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const nomDe = (c: string): string => c.split('\\').pop() ?? c
const VIDE = { categorie: 'bug' as Categorie, titre: '', texte: '', logs: true, piece: null as string | null }
/** Ce qui était en train d'être écrit survit à un tour sur une autre page. */
let brouillon = VIDE

const Etat = ({ s }: { s: StatutTicket }): React.JSX.Element => <span className={`sp-etat sp-${s}`}>{STATUTS[s]}</span>

/** Joindre les logs, ou un fichier de ce PC. */
function Joindre({ joint, changer, streamer, enLigne }: { joint: Joint; changer(j: Joint): void; streamer: boolean; enLigne?: boolean }): React.JSX.Element {
  const [parcourir, setParcourir] = useState(false)
  return <div className="sp-joindre">
    {!enLigne && <label className="sp-case"><input type="checkbox" checked={joint.logs} onChange={e => changer({ ...joint, logs: e.target.checked })} /><span>Joindre mes derniers logs filtrés<small>Jetons, mots de passe, adresses, nom Windows et discussions sont retirés avant l'envoi.</small></span></label>}
    <div className="sp-pieces">
      {enLigne && <button type="button" aria-pressed={joint.logs} onClick={() => changer({ ...joint, logs: !joint.logs })}><Icone nom="journal" />{joint.logs ? 'Logs joints' : 'Joindre mes logs'}</button>}
      {joint.piece ? <button type="button" aria-pressed="true" title="Retirer ce fichier" onClick={() => changer({ ...joint, piece: null })}><Icone nom="fermer" />{streamer ? 'Fichier joint' : nomDe(joint.piece)}</button> : <button type="button" onClick={() => setParcourir(true)}><Icone nom="trombone" />Joindre un fichier</button>}
    </div>
    {parcourir && <Explorateur usage="piece" streamer={streamer} choisir={piece => changer({ ...joint, piece })} fermer={() => setParcourir(false)} />}
  </div>
}

function Nouveau({ streamer, ouvert }: { streamer: boolean; ouvert(id: number): void }): React.JSX.Element {
  const [f, setF] = useState(brouillon), [erreur, setErreur] = useState(''), [envoi, setEnvoi] = useState(false)
  const changer = (x: Partial<typeof VIDE>): void => { brouillon = { ...f, ...x }; setF(brouillon) }
  const envoyer = async (): Promise<void> => {
    setEnvoi(true); setErreur('')
    try { const id = await appeler(window.destin.ouvrirTicket(f)); brouillon = VIDE; ouvert(id) } catch (e) { setErreur(message(e)); setEnvoi(false) }
  }
  return <form className="sp-nouveau" onSubmit={e => { e.preventDefault(); void envoyer() }}>
    <div className="sp-corps defile">
    <h2>Écrire au staff</h2>
    <fieldset className="sp-categories"><legend>De quoi s'agit-il ?</legend><div>{(Object.keys(CATEGORIES) as Categorie[]).map(c => <button type="button" key={c} aria-pressed={f.categorie === c} onClick={() => changer({ categorie: c })}>{CATEGORIES[c]}</button>)}</div></fieldset>
    <label htmlFor="sp-titre">Titre</label><input id="sp-titre" maxLength={80} value={f.titre} placeholder="En quelques mots" onChange={e => changer({ titre: e.target.value })} />
    <label htmlFor="sp-texte">Description</label><textarea id="sp-texte" maxLength={2000} rows={4} value={f.texte} placeholder={f.categorie === 'bug' ? 'Que faisais-tu quand c\'est arrivé ? Est-ce que ça se reproduit ?' : 'Explique ce qui se passe.'} onChange={e => changer({ texte: e.target.value })} />
    <Joindre joint={f} changer={changer} streamer={streamer} />
    </div>
    <footer>{erreur && <p className="sp-erreur" role="alert">{erreur}</p>}<button className="plein" disabled={envoi || f.titre.trim().length < 3 || f.texte.trim().length < 5}>{envoi ? 'Envoi…' : 'Envoyer le ticket'}</button></footer>
  </form>
}

function Fil({ ticket, tour, streamer, relire, nouveau }: { ticket: Ticket; tour: string; streamer: boolean; relire(): Promise<void>; nouveau(): void }): React.JSX.Element {
  const [fil, setFil] = useState<FilTicket | null>(null), [erreur, setErreur] = useState(''), [texte, setTexte] = useState(''), [envoi, setEnvoi] = useState(false), [sur, setSur] = useState(false)
  const [joint, setJoint] = useState<Joint>({ logs: false, piece: null }), [montre, setMontre] = useState(false), cache = streamer && !montre
  const bas = useRef<HTMLDivElement>(null), id = ticket.id
  const lire = useCallback(async () => { try { setFil(await appeler(window.destin.ticket(id))); setErreur('') } catch (e) { setErreur(message(e)) } }, [id])
  useEffect(() => { void lire().then(relire) }, [lire, relire, tour, ticket.maj, ticket.statut])
  const dernier = fil?.messages.at(-1)?.id
  useEffect(() => { bas.current?.scrollIntoView() }, [dernier])
  const envoyer = async (): Promise<void> => {
    if (envoi || !texte.trim() && !joint.logs && !joint.piece) return
    setEnvoi(true)
    try { await appeler(window.destin.relancerTicket(id, texte, joint)); setTexte(''); setJoint({ logs: false, piece: null }); await lire(); await relire() } catch (e) { setErreur(message(e)) } finally { setEnvoi(false) }
  }
  const fermer = (): void => { if (!sur) { setSur(true); return } setSur(false); void appeler(window.destin.fermerTicket(id)).then(lire).then(relire).catch(e => setErreur(message(e))) }
  const statut = fil?.statut ?? ticket.statut, ferme = statut === 'ferme'
  return <div className="sp-fil">
    <header><div><h2>{cache ? `Ticket n° ${id}` : ticket.titre}</h2><p>n° {id}, {nomCategorie(ticket.categorie)}, {quand(ticket.cree)}</p></div><Etat s={statut} />{!ferme && <button className="lien" onBlur={() => setSur(false)} onClick={fermer}>{sur ? 'Confirmer ?' : 'Fermer le ticket'}</button>}</header>
    <div className="sp-messages defile" tabIndex={0} aria-live="polite">
      {cache ? <div className="vide"><p>Mode streamer : ce ticket est caché.</p><button onClick={() => setMontre(true)}>Afficher quand même</button></div>
        : !fil ? <p className="vide">{erreur ? '' : 'Chargement…'}</p>
          : fil.messages.map(m => <section key={m.id} className={m.staff ? 'sp-message sp-staff' : 'sp-message'}><h3>{m.staff ? <>{m.auteur}<b>Staff</b></> : 'Toi'}<time>{quand(m.date)}</time></h3><p>{m.texte}</p>{m.pieces.length > 0 && <ul>{m.pieces.map((p, i) => <li key={i}><Icone nom={p.genre === 'logs' ? 'journal' : 'captures'} />{p.nom}<small>{poids(p.taille)}</small></li>)}</ul>}</section>)}
      <div ref={bas} />
    </div>
    {erreur && <p className="sp-erreur" role="alert">{erreur}</p>}
    {ferme ? <div className="sp-note"><p>Ce ticket est fermé. Pour écrire au staff, ouvre un nouveau ticket.</p><button type="button" onClick={nouveau}>Nouveau ticket</button></div> : <>
    <form className="sp-reponse" onSubmit={e => { e.preventDefault(); void envoyer() }}>
      <textarea aria-label="Message au staff" placeholder="Répondre au staff" rows={2} maxLength={2000} value={texte} onChange={e => setTexte(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void envoyer() } }} />
      <button className="plein" disabled={envoi || !texte.trim() && !joint.logs && !joint.piece}>{envoi ? 'Envoi…' : 'Envoyer'}</button>
    </form>
    <Joindre joint={joint} changer={setJoint} streamer={streamer} enLigne /></>}
  </div>
}

/** Tickets du joueur : la liste, le fil de discussion avec le staff, et le formulaire. */
export function Support({ tickets, streamer, tour, choisi, choisir, relire }: Props): React.JSX.Element {
  const liste = Array.isArray(tickets) ? tickets : [], actuel = liste.find(t => t.id === choisi) ?? null
  const [onglet, setOnglet] = useState<'cours' | 'fermes'>('cours'), fermes = liste.filter(t => t.statut === 'ferme'), cours = liste.filter(t => t.statut !== 'ferme')
  useEffect(() => { void relire() }, [relire])
  // On arrive sur la réponse qui attend, sauf si un ticket est en train d'être écrit.
  const [arrive, setArrive] = useState(false), attendue = liste.find(t => t.nonLus > 0)?.id
  useEffect(() => { if (arrive || tickets === null) return; setArrive(true); if (choisi === null && attendue && brouillon === VIDE) choisir(attendue) }, [arrive, tickets, choisi, attendue, choisir])
  if (tickets === null) return <main className="page"><h1>Support</h1><p className="vide">Chargement…</p></main>
  if (!Array.isArray(tickets)) return <main className="page"><h1>Support</h1><p className="vide">{tickets.panne}</p><div className="boutons"><button onClick={() => void relire()}>Réessayer</button></div></main>
  const vus = onglet === 'cours' ? cours : fermes, attente = (l: Ticket[]): number => l.reduce((n, t) => n + t.nonLus, 0)
  return (
    <main className="page support">
      <h1>Support</h1>
      <div className="contenu">
        <div className="sp-cote">
          <button className={choisi === null ? 'sp-creer actif' : 'sp-creer'} aria-pressed={choisi === null} onClick={() => choisir(null)}>Nouveau ticket</button>
          <div className="onglets">
            {([['cours', 'En cours', cours], ['fermes', 'Fermés', fermes]] as const).map(([c, nom, l]) => <button key={c} aria-pressed={onglet === c} onClick={() => setOnglet(c)}>{nom}{attente(l) > 0 && <b aria-label={`${attente(l)} non lus`}>{attente(l)}</b>}</button>)}
          </div>
          <div className="sp-liste defile">
            {vus.map(t => <button key={t.id} aria-current={t.id === choisi} onClick={() => choisir(t.id)}><strong>{streamer ? `Ticket n° ${t.id}` : t.titre}</strong><span><Etat s={t.statut} />{quand(t.maj)}</span>{t.nonLus > 0 && <b aria-label={`${t.nonLus} non lus`}>{Math.min(t.nonLus, 99)}</b>}</button>)}
            {!vus.length && <p className="vide">{onglet === 'cours' ? 'Aucun ticket en cours.' : 'Aucun ticket fermé.'}</p>}
          </div>
        </div>
        {actuel ? <Fil key={actuel.id} ticket={actuel} tour={tour} streamer={streamer} relire={relire} nouveau={() => choisir(null)} /> : choisi === null ? <Nouveau streamer={streamer} ouvert={id => void relire().then(() => { setOnglet('cours'); choisir(id) })} /> : <div className="sp-fil"><p className="vide">Ce ticket n'existe plus.</p></div>}
      </div>
    </main>
  )
}
