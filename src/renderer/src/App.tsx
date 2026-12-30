import { useCallback, useEffect, useState } from 'react'
import logo from '../assets/logo.png'
import type { Demarrage, MiseAJour, Profil, Progression, Reglages, Statut } from '../../commun/types'
import { Icone, type NomIcone } from './composants/Icone'
import { Lanceur } from './composants/Lanceur'
import { Scene } from './composants/Scene'
import { Accueil } from './ecrans/Accueil'
import { Amis, type EtatAmis } from './ecrans/Amis'
import { Actus, type Nouvelles } from './ecrans/Actus'
import { Connexion } from './ecrans/Connexion'
import { Joueur } from './ecrans/Joueur'
import { Journal } from './ecrans/Journal'
import { Ouverture } from './ecrans/Ouverture'
import { Parametres } from './ecrans/Parametres'
import { appeler, message } from './pont'
import { sons } from './sons'

const REPOS: Progression = { etape: 'repos', libelle: '', detail: '', part: null, vitesse: 0 }
const MENTION = 'Destin Event — un événement Minecraft live entre fans. Projet non affilié à Netflix ni aux ayants droit de la série.'
const PAGES = { accueil: 'Accueil', joueur: 'Espace joueur', amis: 'Amis', actus: 'Actualités', journal: 'Logs', parametres: 'Paramètres' } as const
type Page = keyof typeof PAGES & NomIcone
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
      window.destin.ecouter('plantage', t => { setErreur(t); setPage('journal') }),
      window.destin.ecouter('miseAJour', setMaj)
    ]
    void appeler(window.destin.miseAJour()).then(setMaj).catch(() => {})
    void demarrer()
    return () => fins.forEach(f => f())
  }, [demarrer])

  // Le serveur est interrogé toutes les trente secondes, les actualités toutes les cinq minutes.
  const connecte = !!profil
  useEffect(() => {
    if (!connecte) return
    let vivant = true
    const lireStatut = (): void => { void appeler(window.destin.statut()).then(s => { if (vivant) setStatut(s) }).catch(() => {}) }
    const lireActus = (): void => { void appeler(window.destin.actus()).then(a => { if (vivant) setActus(a) }).catch(() => { if (vivant) setActus(a => Array.isArray(a) ? a : 'panne') }) }
    lireStatut(); lireActus()
    const a = setInterval(lireStatut, 30000), b = setInterval(lireActus, 300000)
    return () => { vivant = false; clearInterval(a); clearInterval(b) }
  }, [connecte])

  // Amis et présence, toutes les quinze secondes.
  const lireAmis = useCallback(async () => { try { setAmis(await appeler(window.destin.amis())) } catch (e) { setAmis({ panne: message(e) }) } }, [])
  useEffect(() => {
    if (!connecte) return
    void lireAmis()
    const h = setInterval(() => void lireAmis(), 15000)
    return () => { clearInterval(h); setAmis(null) }
  }, [connecte, lireAmis])
  const attente = amis && 'amis' in amis ? amis.recues.length + amis.amis.reduce((n, a) => n + a.nonLus, 0) : 0

  const enJeu = progression.etape === 'en-jeu', occupe = progression.etape !== 'repos'
  // Le launcher se tait dès que le jeu est ouvert.
  useEffect(() => { if (reglages) sons.regler(reglages.sons && !enJeu, reglages.volume) }, [reglages, enJeu])
  const anime = (reglages?.animations ?? true) && !calme && !enJeu
  const enregistrer = async (r: Reglages): Promise<void> => setReglages(await appeler(window.destin.enregistrerReglages(r)))
  const deconnecter = (): void => { void appeler(window.destin.deconnexion()).then(() => { setDepart(d => d && { ...d, avertissement: null }); setProfil(null); setPage('accueil') }).catch(e => setErreur(message(e))) }

  const pret = depart && reglages, dedans = pret && profil
  return (
    <div className={`app ${anime ? 'anime' : 'fige'} ${dedans ? 'dedans' : 'porte'} ${page === 'accueil' ? '' : 'lecture'}`}>
      {/* On remonte la rue à mesure que le jeu s'installe ; la porte du manoir s'ouvre au lancement. */}
      <Scene anime={anime} avance={!profil ? 0 : !occupe ? 0.22 : progression.etape === 'lancement' || enJeu ? 1 : 0.3 + 0.6 * (progression.part ?? 0.2)} porte={progression.etape === 'lancement' || enJeu ? 1 : 0} />

      {dedans && <nav className="rail" aria-label="Pages">
        <img src={logo} alt="" />
        {(Object.keys(PAGES) as Page[]).map(p => <button key={p} aria-current={page === p ? 'page' : undefined} aria-label={PAGES[p]} onClick={() => setPage(p)}><Icone nom={p} />{p === 'amis' && attente > 0 && <b aria-label={`${attente} en attente`}>{Math.min(attente, 99)}</b>}<span>{PAGES[p]}</span></button>)}
        {reglages.accesStaff && <button aria-label="Panel staff" onClick={() => void appeler(window.destin.ouvrirPanel()).catch(e => setErreur(message(e)))}><Icone nom="staff" /><span>Panel staff</span></button>}
      </nav>}

      <header className="barre-titre">
        {reglages && <button aria-pressed={reglages.sons} aria-label={reglages.sons ? 'Couper le son' : 'Activer le son'} title={reglages.sons ? 'Couper le son' : 'Activer le son'} onClick={() => void enregistrer({ ...reglages, sons: !reglages.sons })}><Icone nom={reglages.sons ? 'son' : 'muet'} /></button>}
        <button aria-label="Réduire" onClick={() => void window.destin.fenetre('reduire')}><Icone nom="reduire" /></button>
        <button aria-label="Agrandir ou rétablir" onClick={() => void window.destin.fenetre('agrandir')}><Icone nom="agrandir" /></button>
        <button className="fermer" aria-label="Fermer" onClick={() => void window.destin.fenetre('fermer')}><Icone nom="fermer" /></button>
      </header>

      {!pret || maj.etat === 'installation' ? <Ouverture maj={maj} erreur={erreur} reessayer={() => void demarrer()} />
        : !profil ? <Connexion depart={depart} erreurInitiale={depart.avertissement} surConnexion={p => { setErreur(null); setProfil(p) }} reessayer={() => void demarrer()} />
          : page === 'joueur' ? <Joueur profil={profil} anime={anime} occupe={occupe} surDeconnexion={deconnecter} />
            : page === 'amis' ? <Amis amis={amis} relire={lireAmis} /> : page === 'actus' ? <Actus actus={actus} />
              : page === 'journal' ? <Journal lignes={journal} />
                : page === 'parametres' ? <Parametres reglages={reglages} machine={depart.machine} maj={maj} version={depart.version} occupe={occupe} surChange={enregistrer} surErreur={setErreur} />
                  : <Accueil depart={depart} statut={statut} actus={actus} maj={maj} versActus={() => setPage('actus')} />}

      {dedans && <Lanceur profil={profil} nomServeur={depart.nomServeur} statut={statut} progression={progression} reglages={reglages} anime={anime} surErreur={setErreur} versJoueur={() => setPage('joueur')} />}

      {pret && <div className="avis">
        {erreur && <div className="bandeau" role="alert"><p>{erreur}</p>{profil && page !== 'journal' && <button className="lien" onClick={() => setPage('journal')}>Voir les logs</button>}<button className="lien" onClick={() => setErreur(null)}>Fermer</button></div>}
        {maj.etat === 'prete' && maj.propose && <div className="bandeau maj" role="status"><p>La version {maj.version} du launcher est prête. L'installer ?</p><button className="plein" onClick={() => void appeler(window.destin.installerMiseAJour()).catch(e => setErreur(message(e)))}>Maintenant</button><button onClick={() => void window.destin.reporterMiseAJour()}>Plus tard</button></div>}
        {maj.etat === 'prete' && maj.dans !== null && <div className="bandeau maj" role="status"><p>Le launcher passe en version {maj.version} et redémarre dans {maj.dans} s.</p><button className="lien" onClick={() => void window.destin.reporterMiseAJour()}>Plus tard</button></div>}
      </div>}
      <footer className="mention">{MENTION}</footer>
    </div>
  )
}
