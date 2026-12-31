import { useCallback, useEffect, useRef, useState } from 'react'
import logo from '../assets/logo.png'
import { pourLeDirect } from '../../commun/masque'
import { Support, type EtatTickets } from './ecrans/Support'
import type { ActionEssai, Amis as ListeAmis, Demarrage, MiseAJour, MonPersonnage, Page, Profil, Progression, Regie, Reglages, Signal, Statut } from '../../commun/types'
import { Essai } from './composants/Essai'
import { Icone } from './composants/Icone'
import { Interception } from './composants/Interception'
import { Lanceur } from './composants/Lanceur'
import { Rappel } from './composants/Rappel'
import { Scene } from './composants/Scene'
import { Volume } from './composants/Volume'
import { Accueil } from './ecrans/Accueil'
import { Amis, type EtatAmis } from './ecrans/Amis'
import { Actus, type Nouvelles } from './ecrans/Actus'
import { Captures } from './ecrans/Captures'
import { Connexion } from './ecrans/Connexion'
import { Credits } from './ecrans/Credits'
import { Decompte } from './ecrans/Decompte'
import { Filet } from './composants/Filet'
import { Joueur } from './ecrans/Joueur'
import { Journal } from './ecrans/Journal'
import { Maintenance } from './ecrans/Maintenance'
import { Ouverture } from './ecrans/Ouverture'
import { Parametres } from './ecrans/Parametres'
import { appeler, message } from './pont'
import { sons } from './sons'

const REPOS: Progression = { etape: 'repos', libelle: '', detail: '', part: null, vitesse: 0 }
const MENTION = 'Destin Event — un événement Minecraft live entre fans. Projet non affilié à Netflix ni aux ayants droit de la série.'
const PAGES = { accueil: 'Accueil', joueur: 'Espace joueur', amis: 'Amis', support: 'Support', actus: 'Actualités', captures: 'Captures', journal: 'Logs', parametres: 'Paramètres' } as const satisfies Record<Page, string>
const RIEN: Regie = { fermeture: null, diffusion: null, decompte: null }
/** Petite mémoire de cette fenêtre : signaux déjà vus, annonce déjà fermée. */
const memoire = (cle: string): string => { try { return localStorage.getItem(cle) ?? '' } catch { return '' } }
const retenir = (cle: string, v: string): void => { try { localStorage.setItem(cle, v) } catch { /* sans importance */ } }
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches

export function App(): React.JSX.Element {
  const [depart, setDepart] = useState<Demarrage | null>(null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [reglages, setReglages] = useState<Reglages | null>(null)
  const [progression, setProgression] = useState(REPOS)
  const [journal, setJournal] = useState<string[]>([])
  const [erreur, setErreur] = useState<string | null>(null)
  const [maj, setMaj] = useState<MiseAJour>({ etat: 'inactive' })
  const [page, setPage] = useState<Page>('accueil')
  const [statut, setStatut] = useState<Statut | null>(null)
  const [actus, setActus] = useState<Nouvelles>(null)
  const [amis, setAmis] = useState<EtatAmis>(null)
  const [avis, setAvis] = useState('')
  // Après un plantage, la bannière propose d'envoyer les logs, puis mène au ticket.
  const [plantage, setPlantage] = useState<null | 'propose' | 'envoi' | number>(null)

  const demarrer = useCallback(async () => {
    setDepart(null); setErreur(null)
    try {
      const d = await appeler(window.destin.demarrage())
      setDepart(d); setProfil(d.profil); setReglages(d.reglages); setJournal([...d.journal])
    } catch (e) { setErreur(message(e)) }
  }, [])
  useEffect(() => {
    const fins = [
      window.destin.ecouter('progression', setProgression),
      window.destin.ecouter('journal', l => setJournal(j => [...j, ...l].slice(-3000))),
      window.destin.ecouter('plantage', t => { setErreur(t); setPlantage('propose'); setPage('journal') }),
      window.destin.ecouter('miseAJour', setMaj),
      window.destin.ecouter('avis', setAvis),
      window.destin.ecouter('aller', p => { setPage(p); setCredits(false) })
    ]
    void appeler(window.destin.miseAJour()).then(setMaj).catch(() => {})
    void demarrer()
    return () => fins.forEach(f => f())
  }, [demarrer])

  // Mode test : un faux joueur prend la place du compte. « tic » fait relire ce qu'une commande du test vient de changer.
  const [essai, setEssai] = useState(false), [simules, setSimules] = useState<ReadonlySet<ActionEssai>>(new Set()), [tic, setTic] = useState(0)

  // Temps réel : ce signal change dès que le staff modifie quelque chose. Rien n'est demandé pendant une partie.
  const [signal, setSignal] = useState(''), [signalT, setSignalT] = useState(''), [signalS, setSignalS] = useState(''), [reveil, setReveil] = useState(0), demarre = !!depart, joue = progression.etape === 'en-jeu'
  useEffect(() => {
    if (!demarre || joue) return
    let vivant = true, encours = false
    const lire = (): void => { if (encours) return; encours = true; void appeler(window.destin.direct()).then(d => { if (!vivant) return; if (d.n) setSignal(d.n); if (d.t) setSignalT(d.t); if (d.s) setSignalS(d.s) }).catch(() => {}).finally(() => { encours = false }) }
    lire()
    const h = setInterval(lire, 3000)
    return () => { vivant = false; clearInterval(h) }
  }, [demarre, joue])

  // On revient sur le launcher, ou Internet revient : tout est relu sans attendre.
  useEffect(() => {
    let dernier = Date.now()
    const revenir = (): void => { if (document.hidden || Date.now() - dernier < 5000) return; dernier = Date.now(); setReveil(n => n + 1) }
    document.addEventListener('visibilitychange', revenir); addEventListener('focus', revenir); addEventListener('online', revenir)
    return () => { document.removeEventListener('visibilitychange', revenir); removeEventListener('focus', revenir); removeEventListener('online', revenir) }
  }, [])

  // Maintenance totale. Au départ, on attend la réponse deux secondes au plus ; ensuite, une panne du site ne change rien.
  // Deux échecs de suite : le site est injoignable, et on le dit. Une seule réponse perdue ne se voit pas.
  const [regie, setRegie] = useState<Regie | undefined>(undefined), [panne, setPanne] = useState(false), echecs = useRef(0)
  useEffect(() => {
    if (!demarre) return
    let vivant = true, encore = 0
    const lire = (): void => {
      void appeler(window.destin.regie()).then(r => { if (!vivant) return; echecs.current = 0; setPanne(false); setRegie(r) })
        .catch(() => { if (!vivant) return; setRegie(r => r ?? RIEN); if (++echecs.current >= 2) setPanne(true); else encore = window.setTimeout(lire, 4000) })
    }
    lire()
    const a = setTimeout(() => setRegie(r => r ?? RIEN), 2000), b = setInterval(lire, 30000)
    return () => { vivant = false; clearTimeout(a); clearTimeout(encore); clearInterval(b) }
  }, [demarre, signal, tic, reveil])
  const fermeture = regie?.fermeture, diffusion = regie?.diffusion, decompte = regie?.decompte && regie.decompte.fin > Date.now() - 600000 ? regie.decompte : null
  const [diffusionFermee, setDiffusionFermee] = useState(() => memoire('annonce-fermee')), [panneFermee, setPanneFermee] = useState(false)
  useEffect(() => { if (!panne) setPanneFermee(false) }, [panne])
  // Le site reconnaît le staff, qui peut entrer et jouer malgré la maintenance.
  const [staff, setStaff] = useState(false), [passe, setPasse] = useState(false)
  const enTravaux = !!fermeture || statut?.etat === 'maintenance', compte = profil?.uuid
  useEffect(() => {
    if (!enTravaux || !compte) { setStaff(false); setPasse(false); return }
    let vivant = true
    void appeler(window.destin.staff()).then(s => { if (vivant) setStaff(s) }).catch(() => {})
    return () => { vivant = false }
  }, [enTravaux, compte, signal])

  // Le serveur est interrogé toutes les dix secondes (trente en jeu) et dès que la partie bouge ; les actualités dès que le staff publie, et toutes les minutes au cas où.
  const connecte = !!profil
  useEffect(() => {
    if (!connecte) return
    let vivant = true
    const lireStatut = (frais: boolean): void => { void appeler(window.destin.statut(frais)).then(s => { if (vivant) setStatut(s) }).catch(() => {}) }
    lireStatut(true)
    const h = setInterval(() => lireStatut(false), joue ? 30000 : 10000)
    return () => { vivant = false; clearInterval(h) }
  }, [connecte, signal, signalS, reveil, joue])
  useEffect(() => {
    if (!connecte) return
    let vivant = true
    const lireActus = (): void => { void appeler(window.destin.actus()).then(a => { if (vivant) setActus(a) }).catch(() => { if (vivant) setActus(a => Array.isArray(a) ? a : 'panne') }) }
    lireActus()
    const h = joue ? 0 : setInterval(lireActus, 60000)
    return () => { vivant = false; clearInterval(h) }
  }, [connecte, signal, reveil, joue])
  // Actualités pas encore lues : une pastille, et un mot quand l'une arrive sous les yeux du joueur.
  const [lues, setLues] = useState<ReadonlySet<string> | null>(() => { const m = memoire('actus-lues'); return m ? new Set(m.split(',')) : null }), annoncees = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!Array.isArray(actus)) return
    const ids = actus.map(a => a.id), avant = annoncees.current
    annoncees.current = new Set([...avant ?? [], ...ids])
    const neuve = avant && page !== 'actus' ? actus.find(a => !avant.has(a.id)) : undefined
    if (neuve) setAvis(`Nouvelle actualité : ${neuve.titre}`)
    // À la première ouverture, rien n'est en retard.
    if (page === 'actus' || !lues) {
      if (lues && ids.every(i => lues.has(i))) return
      setLues(new Set(ids))
      try { localStorage.setItem('actus-lues', ids.join(',') || '-') } catch { /* sans mémoire, la pastille revient */ }
    }
  }, [actus, page, lues])
  const inedites = Array.isArray(actus) && lues ? actus.filter(a => !lues.has(a.id)).length : 0

  // Amis et présence, toutes les quinze secondes.
  const tour = useRef(0)
  const lireAmis = useCallback(async () => {
    const n = ++tour.current // une réponse dépassée ne remplace pas une plus récente
    const a = await appeler(window.destin.amis()).catch(e => ({ panne: message(e) }))
    if (n === tour.current) setAmis(a)
  }, [])
  const modifierAmis = useCallback((f: (a: ListeAmis) => ListeAmis) => { tour.current++; setAmis(a => a && 'amis' in a ? f(a) : a) }, [])
  useEffect(() => {
    if (!connecte) return
    void lireAmis()
    const h = setInterval(() => void lireAmis(), essai ? 2000 : 15000)
    return () => { clearInterval(h); tour.current++ }
  }, [connecte, compte, essai, reveil, lireAmis])
  useEffect(() => () => setAmis(null), [connecte, compte, essai])
  const demandes = amis && 'amis' in amis ? amis.recues.length : 0, nonLus = amis && 'amis' in amis ? amis.amis.reduce((n, a) => n + a.nonLus, 0) : 0, attente = demandes + nonLus
  const detail = [demandes && `${demandes} demande${demandes > 1 ? 's' : ''} d'ami`, nonLus && `${nonLus} message${nonLus > 1 ? 's' : ''}`].filter(Boolean).join(', ')

  // Tickets : relus dès que le staff répond, et toutes les minutes au cas où.
  const [tickets, setTickets] = useState<EtatTickets>(null), [ticketOuvert, setTicketOuvert] = useState<number | null>(null), tourT = useRef(0)
  const lireTickets = useCallback(async () => {
    const n = ++tourT.current, l = await appeler(window.destin.tickets()).catch(e => ({ panne: message(e) }))
    if (n === tourT.current) setTickets(avant => Array.isArray(l) || !Array.isArray(avant) ? l : avant)
  }, [])
  useEffect(() => { setTickets(null); setTicketOuvert(null); setPlantage(null) }, [compte])
  useEffect(() => {
    if (!connecte) return
    void lireTickets()
    const h = setInterval(() => void lireTickets(), essai ? 2000 : 60000)
    return () => { clearInterval(h); tourT.current++ }
  }, [connecte, compte, essai, signalT, lireTickets])
  const reponses = Array.isArray(tickets) ? tickets.reduce((n, t) => n + t.nonLus, 0) : 0
  const pastilles: Partial<Record<Page, [n: number, detail: string]>> = { amis: [attente, detail], support: [reponses, `${reponses} réponse${reponses > 1 ? 's' : ''} du staff`], actus: [inedites, `${inedites} nouvelle${inedites > 1 ? 's' : ''}`] }

  // Vies et boucle : l'ambiance du launcher en dépend.
  const [perso, setPerso] = useState<MonPersonnage | null>(null), [credits, setCredits] = useState(false)
  useEffect(() => {
    if (!connecte || joue) return
    let vivant = true
    const lire = (): void => { void appeler(window.destin.personnage()).then(p => { if (vivant) setPerso(p) }).catch(() => {}) }
    lire()
    const h = setInterval(lire, 60000)
    return () => { vivant = false; clearInterval(h) }
  }, [connecte, compte, joue, signal, tic])
  useEffect(() => { setPerso(null); setCredits(false) }, [compte])
  const elimine = !!perso?.viesMax && perso.elimine, sursis = !!perso?.viesMax && !elimine && perso.vies === 1

  // Signaux du staff : chacun n'est montré qu'une fois à ce joueur, l'un après l'autre.
  const [signaux, setSignaux] = useState<Signal[]>([]), vus = useRef(new Set<string>())
  useEffect(() => {
    setSignaux([])
    vus.current = new Set(compte ? memoire(`signaux-${compte}`).split(',') : [])
  }, [compte])
  useEffect(() => {
    if (!compte || joue) return
    let vivant = true
    void appeler(window.destin.signaux()).then(l => {
      const neufs = l.filter(s => !vus.current.has(String(s.id)))
      if (!vivant || !neufs.length) return
      for (const s of neufs) vus.current.add(String(s.id))
      if (!essai) retenir(`signaux-${compte}`, [...vus.current].slice(-200).join(','))
      setSignaux(f => [...f, ...neufs])
    }).catch(() => {})
    return () => { vivant = false }
  }, [compte, joue, essai, signal, tic])
  const signalFini = useCallback(() => setSignaux(f => f.slice(1)), [])

  const [rappel, setRappel] = useState(false), rappelFini = useCallback(() => setRappel(false), [])
  useEffect(() => { if (joue) setRappel(false) }, [joue])

  const enJeu = joue, occupe = progression.etape !== 'repos'
  // Le launcher se tait dès que le jeu est ouvert.
  useEffect(() => { if (reglages) sons.regler(reglages.sons && !enJeu, reglages.volume) }, [reglages, enJeu])
  const anime = (reglages?.animations ?? true) && !calme && !enJeu
  const enregistrer = async (r: Reglages): Promise<void> => setReglages(await appeler(window.destin.enregistrerReglages(r)))
  // Le son change tout de suite ; le fichier n'est écrit qu'une fois le curseur posé.
  const courants = useRef(reglages), ecriture = useRef(0)
  courants.current = reglages
  const changerSon = (actifs: boolean, volume: number): void => {
    setReglages(r => r && { ...r, sons: actifs, volume })
    clearTimeout(ecriture.current)
    ecriture.current = window.setTimeout(() => { if (courants.current) void appeler(window.destin.enregistrerReglages(courants.current)).catch(e => setErreur(message(e))) }, 250)
  }
  const essayer = async (a: ActionEssai): Promise<void> => {
    try {
      const p = await appeler(window.destin.essai(a))
      if (a === 'entrer' || a === 'quitter') { setEssai(a === 'entrer'); setProfil(p); setPage(a === 'entrer' ? 'joueur' : 'accueil'); setStaff(false); setPasse(false); setErreur(null); setSimules(new Set()); setRegie(r => r && RIEN); setPanne(false); echecs.current = 0 }
      if (a === 'maintenance' || a === 'rebours' || a === 'panne' || a === 'derniere-vie' || a === 'elimine') setSimules(s => {
        const n = new Set(s), avait = n.delete(a)
        if (a === 'derniere-vie' || a === 'elimine') { n.delete('derniere-vie'); n.delete('elimine') }
        if (!avait) n.add(a)
        return n
      })
      if (a === 'rebours') setPage('accueil')
      if (a === 'demande' || a === 'message') await lireAmis(); else if (a === 'reponse') await lireTickets(); else if (a !== 'erreur') setTic(n => n + 1)
    } catch (e) { setErreur(message(e)) }
  }
  const deconnecter = (): void => { if (essai) { void essayer('quitter'); return } void appeler(window.destin.deconnexion()).then(() => { setDepart(d => d && { ...d, avertissement: null }); setProfil(null); setPage('accueil') }).catch(e => setErreur(message(e))) }

  const pret = depart && reglages && regie !== undefined
  // Une partie ou une installation en cours n'est pas coupée.
  const ferme = pret && fermeture && !occupe && !(passe && (staff || !profil)), dedans = pret && profil && !ferme
  const aller = (p: Page): void => { setPage(p); setCredits(false) }
  const suivre = (id: number): void => { setTicketOuvert(id); aller('support'); void lireTickets() }
  const fermerErreur = (): void => { setErreur(null); setPlantage(null) }
  const envoyerPlantage = (): void => { setPlantage('envoi'); void appeler(window.destin.envoyerJournal(true)).then(setPlantage).catch(e => { setPlantage('propose'); setErreur(message(e)) }) }
  const ouvrirPanel = (): void => { void appeler(window.destin.ouvrirPanel()).catch(e => setErreur(message(e))) }
  return (
    <div className={`app ${anime ? 'anime' : 'fige'} ${dedans ? 'dedans' : 'porte'} ${page === 'accueil' && !credits ? '' : 'lecture'} ${dedans && elimine ? 'perdu' : dedans && sursis ? 'en-sursis' : ''}`}>
      {/* On remonte la rue à mesure que le jeu s'installe ; la porte du manoir s'ouvre au lancement. */}
      <Scene anime={anime} avance={!profil ? 0 : !occupe ? 0.22 : progression.etape === 'lancement' || enJeu ? 1 : 0.3 + 0.6 * (progression.part ?? 0.2)} porte={progression.etape === 'lancement' || enJeu ? 1 : 0} />

      {dedans && <nav className="rail" aria-label="Pages">
        <img src={logo} alt="" />
        {(Object.keys(PAGES) as Page[]).map(p => { const [n, d] = pastilles[p] ?? [0, '']; return <button key={p} className={p === 'journal' ? 'bas' : ''} aria-current={page === p && !credits ? 'page' : undefined} aria-label={PAGES[p]} onClick={() => aller(p)}><Icone nom={p} />{n > 0 && <b aria-label={d}>{Math.min(n, 99)}</b>}<span>{PAGES[p]}{n > 0 && ` : ${d}`}</span></button> })}
        {reglages.accesStaff && <button aria-label="Panel staff" onClick={ouvrirPanel}><Icone nom="staff" /><span>Panel staff</span></button>}
      </nav>}

      <header className="barre-titre">
        {essai && <Essai actifs={simules} faire={a => void essayer(a)} />}
        {reglages?.streamer && !essai && <span className="en-direct">Mode streamer</span>}
        {reglages && <Volume sons={reglages.sons} volume={reglages.volume} changer={changerSon} />}
        <button aria-label="Réduire" onClick={() => void window.destin.fenetre('reduire')}><Icone nom="reduire" /></button>
        <button aria-label="Agrandir ou rétablir" onClick={() => void window.destin.fenetre('agrandir')}><Icone nom="agrandir" /></button>
        <button className="fermer" aria-label="Fermer" onClick={() => void window.destin.fenetre('fermer')}><Icone nom="fermer" /></button>
      </header>

      <Filet key={credits ? 'credits' : page} bouton="Revenir à l'accueil" reprendre={() => { setCredits(false); setPage('accueil') }}>
      {!pret || maj.etat === 'installation' ? <Ouverture maj={maj} erreur={erreur} reessayer={() => void demarrer()} />
        : ferme ? <Maintenance fermeture={fermeture} connecte={!!profil} staff={staff} panel={reglages.accesStaff} entrer={() => setPasse(true)} ouvrirPanel={ouvrirPanel} />
        : !profil ? <Connexion depart={depart} essayer={reglages.accesStaff ? () => void essayer('entrer') : null} erreurInitiale={depart.avertissement} surConnexion={p => { setErreur(null); setProfil(p) }} reessayer={() => void demarrer()} />
          : credits ? <Credits profil={profil} perso={perso} fermer={() => setCredits(false)} />
          : page === 'joueur' ? <Joueur profil={profil} perso={perso} amis={amis} anime={anime} occupe={occupe} versAmis={() => setPage('amis')} surProfil={setProfil} surDeconnexion={deconnecter} />
            : page === 'amis' ? <Amis amis={amis} anime={anime} streamer={reglages.streamer} relire={lireAmis} modifier={modifierAmis} /> : page === 'support' ? <Support tickets={tickets} streamer={reglages.streamer} tour={signalT} choisi={ticketOuvert} choisir={setTicketOuvert} relire={lireTickets} />
              : page === 'actus' ? <Actus actus={actus} />
              : page === 'journal' ? <Journal lignes={journal} streamer={reglages.streamer} suivre={suivre} />
                : page === 'captures' ? <Captures />
                : page === 'parametres' ? <Parametres reglages={reglages} machine={depart.machine} maj={maj} version={depart.version} site={depart.site} occupe={occupe} essai={essai} essayer={() => void essayer('entrer')} surChange={enregistrer} surImport={setReglages} surErreur={setErreur} />
                  : decompte ? <Decompte cible={decompte} occupe={occupe} surErreur={setErreur} />
                  : <Accueil depart={depart} statut={statut} actus={actus} maj={maj} occupe={occupe} surErreur={setErreur} versActus={() => setPage('actus')} />}
      </Filet>

      {dedans && <Lanceur profil={profil} perso={perso} essai={essai} staff={staff} nomServeur={depart.nomServeur} statut={statut} progression={progression} reglages={reglages} anime={anime} surErreur={t => { setRappel(false); setErreur(t) }} surJouer={() => { if (reglages.rappel && !elimine) setRappel(true) }} versCredits={() => setCredits(true)} versJoueur={() => aller('joueur')} />}
      {dedans && rappel && occupe && !joue && <Rappel streamer={reglages.streamer} basculerStreamer={() => void enregistrer({ ...reglages, streamer: !reglages.streamer }).catch(e => setErreur(message(e)))} fini={rappelFini} jamais={() => { setRappel(false); void enregistrer({ ...reglages, rappel: false }).catch(e => setErreur(message(e))) }} />}
      {dedans && signaux[0] && <Interception key={signaux[0].id} signal={signaux[0]} anime={anime} fini={signalFini} />}

      {pret && <div className="avis">
        {erreur && <div className="bandeau" role="alert"><p>{typeof plantage === 'number' ? 'Tes logs sont chez le staff. Sa réponse arrivera dans Support.' : reglages.streamer ? pourLeDirect(erreur) : erreur}</p>{profil && plantage !== null && (typeof plantage === 'number' ? <button className="plein" onClick={() => { suivre(plantage); fermerErreur() }}>Suivre la réponse</button> : <button className="plein" disabled={plantage === 'envoi'} onClick={envoyerPlantage}>{plantage === 'envoi' ? 'Envoi…' : 'Envoyer les logs au staff'}</button>)}{profil && page !== 'journal' && <button className="lien" onClick={() => aller('journal')}>Voir les logs</button>}<button className="lien" onClick={fermerErreur}>Fermer</button></div>}
        {diffusion && diffusion.id !== diffusionFermee && <div className={`bandeau ${diffusion.alerte ? 'urgent' : 'staff'}`} role={diffusion.alerte ? 'alert' : 'status'}><p><strong>Staff</strong>{diffusion.texte}</p><button className="lien" onClick={() => { setDiffusionFermee(diffusion.id); retenir('annonce-fermee', diffusion.id) }}>Fermer</button></div>}
        {panne && !panneFermee && <div className="bandeau panne-site" role="status"><p>Le site ne répond pas. Tu vois les dernières informations connues, et tu peux quand même jouer.</p><button className="lien" onClick={() => setPanneFermee(true)}>Fermer</button></div>}
        {avis && <div className="bandeau panne-site" role="status"><p>{avis}</p><button className="lien" onClick={() => setAvis('')}>Fermer</button></div>}
        {maj.etat === 'prete' && maj.propose && <div className="bandeau maj" role="status"><p>La version {maj.version} du launcher est prête. L'installer ?</p><button className="plein" onClick={() => void appeler(window.destin.installerMiseAJour()).catch(e => setErreur(message(e)))}>Maintenant</button><button onClick={() => void window.destin.reporterMiseAJour()}>Plus tard</button></div>}
        {maj.etat === 'prete' && maj.dans !== null && <div className="bandeau maj" role="status"><p>Le launcher passe en version {maj.version} et redémarre dans {maj.dans} s.</p><button className="lien" onClick={() => void window.destin.reporterMiseAJour()}>Plus tard</button></div>}
      </div>}
      <footer className="mention">{MENTION}</footer>
    </div>
  )
}
