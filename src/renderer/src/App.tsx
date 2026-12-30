import { useCallback, useEffect, useState } from 'react'
import type { Demarrage, MiseAJour, Profil, Progression, Reglages } from '../../commun/types'
import { Accueil } from './ecrans/Accueil'
import { Connexion } from './ecrans/Connexion'
import { Logs } from './ecrans/Logs'
import { Parametres } from './ecrans/Parametres'
import { Scene } from './composants/Scene'
import { appeler, message } from './pont'
import { sons } from './sons'

const REPOS: Progression = { etape: 'repos', libelle: '', detail: '', part: null, vitesse: 0 }
const MENTION = 'Destin Event — un événement Minecraft live entre fans. Projet non affilié à Netflix ni aux ayants droit de la série.'
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches

export function App(): React.JSX.Element {
  const [depart, setDepart] = useState<Demarrage | null>(null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [reglages, setReglages] = useState<Reglages | null>(null)
  const [progression, setProgression] = useState(REPOS)
  const [journal, setJournal] = useState<string[]>([])
  const [erreur, setErreur] = useState<string | null>(null)
  const [maj, setMaj] = useState<MiseAJour>({ etat: 'aucune' })
  const [panneau, setPanneau] = useState<'parametres' | 'logs' | null>(null)

  const demarrer = useCallback(async () => {
    setDepart(null)
    try {
      const d = await appeler(window.destin.demarrage())
      setDepart(d); setProfil(d.profil); setReglages(d.reglages); setJournal([...d.journal])
    } catch (e) { setErreur(message(e)) }
  }, [])
  useEffect(() => {
    const fins = [
      window.destin.ecouter('progression', setProgression),
      window.destin.ecouter('journal', l => setJournal(j => [...j, ...l].slice(-3000))),
      window.destin.ecouter('plantage', t => { setErreur(t); setPanneau('logs') }),
      window.destin.ecouter('miseAJour', setMaj)
    ]
    void demarrer()
    return () => fins.forEach(f => f())
  }, [demarrer])

  const enJeu = progression.etape === 'en-jeu'
  // Le launcher se tait dès que le jeu est ouvert.
  useEffect(() => { if (reglages) sons.regler(reglages.sons && !enJeu) }, [reglages, enJeu])
  const anime = !!reglages?.animations && !calme && !enJeu
  const enregistrer = async (r: Reglages): Promise<void> => setReglages(await appeler(window.destin.enregistrerReglages(r)))
  const fermerPanneau = useCallback(() => setPanneau(null), [])

  return (
    <div className={`app ${anime ? 'anime' : 'fige'} ${profil ? '' : 'porte'}`}>
      {/* On remonte la rue à mesure que le jeu s'installe ; la porte du manoir s'ouvre au lancement. */}
      <Scene anime={anime} avance={!profil ? 0 : progression.etape === 'repos' ? 0.22 : progression.etape === 'lancement' || enJeu ? 1 : 0.3 + 0.6 * (progression.part ?? 0.2)} porte={progression.etape === 'lancement' || enJeu ? 1 : 0} />
      <header className="barre-titre">
        {reglages && <>
          <button className="icone" aria-pressed={reglages.sons} aria-label={reglages.sons ? 'Couper le son' : 'Activer le son'} title={reglages.sons ? 'Couper le son' : 'Activer le son'} onClick={() => void enregistrer({ ...reglages, sons: !reglages.sons })}>
            <svg viewBox="0 0 16 16"><path d="M2 6h3l4-3v10L5 10H2z" />{reglages.sons ? <path className="trait" d="M11 5.5c1.3 1.4 1.3 3.6 0 5M13 4c2.2 2.3 2.2 5.700 0 8" /> : <path className="trait" d="M11 6l4 4M15 6l-4 4" />}</svg></button>
          <button className="icone" aria-label="Logs" title="Logs" aria-expanded={panneau === 'logs'} onClick={() => setPanneau(p => p === 'logs' ? null : 'logs')}><svg viewBox="0 0 16 16"><path className="trait" d="M2 4l4 4-4 4M8 12h6" /></svg></button>
          <button className="icone" aria-label="Paramètres" title="Paramètres" onClick={() => setPanneau('parametres')}><svg viewBox="0 0 16 16"><path className="trait" d="M2 4.500h7M13 4.500h1M2 11.500h1M7 11.500h7" /><circle className="trait" cx="11" cy="4.500" r="1.800" /><circle className="trait" cx="5" cy="11.500" r="1.800" /></svg></button>
          <span className="separation" />
        </>}
        <button className="icone" aria-label="Réduire" onClick={() => void window.destin.fenetre('reduire')}><svg viewBox="0 0 16 16"><path className="trait" d="M3 8h10" /></svg></button>
        <button className="icone" aria-label="Agrandir ou rétablir" onClick={() => void window.destin.fenetre('agrandir')}><svg viewBox="0 0 16 16"><path className="trait" d="M3.500 3.500h9v9h-9z" /></svg></button>
        <button className="icone fermer" aria-label="Fermer" onClick={() => void window.destin.fenetre('fermer')}><svg viewBox="0 0 16 16"><path className="trait" d="M4 4l8 8M12 4l-8 8" /></svg></button>
      </header>

      {!depart || !reglages ? <main className="chargement" role="status">{erreur ? <><p>{erreur}</p><button onClick={() => { setErreur(null); void demarrer() }}>Réessayer</button></> : 'Ouverture…'}</main>
        : !profil ? <Connexion depart={depart} erreurInitiale={depart.avertissement} surConnexion={p => { setErreur(null); setProfil(p) }} reessayer={() => void demarrer()} />
          : <Accueil profil={profil} nomServeur={depart.nomServeur} progression={progression} reglages={reglages} anime={anime} surErreur={setErreur}
              surDeconnexion={() => void appeler(window.destin.deconnexion()).then(() => { setDepart({ ...depart, avertissement: null }); setProfil(null) }).catch(e => setErreur(message(e)))} />}

      {erreur && depart && <div className="bandeau" role="alert"><p>{erreur}</p><button className="lien" onClick={() => setPanneau('logs')}>Voir les logs</button><button className="icone" aria-label="Fermer le message" onClick={() => setErreur(null)}>✕</button></div>}
      {maj.etat === 'prete' && !enJeu && <div className="bandeau maj" role="status"><p>La version {maj.version} du launcher est prête.</p><button className="lien" onClick={() => void appeler(window.destin.installerMiseAJour()).catch(e => setErreur(message(e)))}>Redémarrer</button></div>}
      {panneau === 'logs' && <Logs lignes={journal} fermer={fermerPanneau} />}
      {panneau === 'parametres' && depart && reglages && <Parametres reglages={reglages} machine={depart.machine} occupe={progression.etape !== 'repos'} surChange={enregistrer} fermer={fermerPanneau} surErreur={setErreur} />}
      <footer className="mention">{MENTION}{depart && <span>v{depart.version}</span>}</footer>
    </div>
  )
}