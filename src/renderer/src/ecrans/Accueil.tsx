import { useEffect, useState } from 'react'
import logo from '../../assets/logo.png'
import type { Actu, Profil, Progression, Reglages, Statut } from '../../../commun/types'
import { Sablier } from '../composants/Sablier'
import { Tete } from '../composants/Tete'
import { appeler, message } from '../pont'
import { sons } from '../sons'

interface Props { profil: Profil; nomServeur: string; progression: Progression; reglages: Reglages; anime: boolean; surErreur(t: string): void; surDeconnexion(): void }

const TITRES = { 'en-ligne': 'En ligne', 'hors-ligne': 'Hors ligne', maintenance: 'Maintenance' } as const
const jour = (iso: string): string => iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
const vitesse = (o: number): string => o > 1e6 ? `${(o / 1e6).toFixed(1).replace('.', ',')} Mo/s` : `${Math.round(o / 1e3)} Ko/s`

function Nouvelle({ a, une }: { a: Actu; une: boolean }): React.JSX.Element {
  return (
    <article className={`${une ? 'une' : ''} ${/teaser/i.test(a.etiquette) ? 'teaser' : ''}`}>
      {a.etiquette && <span className="etiquette">{a.etiquette}</span>}
      <h3>{a.titre}</h3><p>{a.contenu}</p>
      <footer>{[jour(a.date), a.auteur].filter(Boolean).join(' · ')}{a.lien && <button className="lien" onClick={() => void window.destin.ouvrirLien(a.lien!)}>En savoir plus</button>}</footer>
    </article>
  )
}

export function Accueil({ profil, nomServeur, progression: p, reglages, anime, surErreur, surDeconnexion }: Props): React.JSX.Element {
  const [statut, setStatut] = useState<Statut | null>(null)
  const [actus, setActus] = useState<Actu[] | 'panne' | null>(null)
  useEffect(() => {
    let vivant = true
    const lireStatut = (): void => { void appeler(window.destin.statut()).then(s => { if (vivant) setStatut(s) }).catch(() => {}) }
    const lireActus = (): void => { void appeler(window.destin.actus()).then(a => { if (vivant) setActus(a) }).catch(() => { if (vivant) setActus(a => Array.isArray(a) ? a : 'panne') }) }
    lireStatut(); lireActus()
    const a = setInterval(lireStatut, 30000), b = setInterval(lireActus, 300000)
    return () => { vivant = false; clearInterval(a); clearInterval(b) }
  }, [])

  const occupe = p.etape !== 'repos', enJeu = p.etape === 'en-jeu', maintenance = statut?.etat === 'maintenance'
  const jouer = async (): Promise<void> => { sons.claquer(); try { await appeler(window.destin.jouer()) } catch (e) { surErreur(message(e)) } }
  const pct = p.part === null ? null : Math.floor(p.part * 100)
  const mot = enJeu ? 'EN JEU' : 'JOUER'

  return (
    <main className="accueil">
      <img className="logo" src={logo} alt="DestinEvent" />
      <div className="profil verre">
        <Tete profil={profil} anime={anime} />
        <div><strong>{profil.pseudo}</strong><button className="lien" disabled={occupe} onClick={surDeconnexion}>Se déconnecter</button></div>
      </div>

      <aside className="verre" aria-labelledby="titre-actus">
        <h2 id="titre-actus">Actualités</h2>
        <div className="actus" tabIndex={0} aria-label="Liste des actualités">
          {actus === null && <p className="vide">Chargement…</p>}
          {actus === 'panne' && <p className="vide">Les actualités ne répondent pas. Nouvel essai dans quelques minutes.</p>}
          {Array.isArray(actus) && !actus.length && <p className="vide">Rien à signaler. Pour l'instant.</p>}
          {Array.isArray(actus) && actus.map((a, i) => <Nouvelle key={`${a.date}${a.titre}`} a={a} une={i === 0} />)}
        </div>
      </aside>

      <section className={`socle ${occupe && !enJeu ? 'occupe' : ''}`}>
        <div className={`statut ${statut?.etat ?? 'inconnu'}`} role="status">
          <strong><i />{statut ? TITRES[statut.etat] : 'Recherche du serveur…'}</strong>
          {statut?.etat === 'en-ligne' && <span><b>{statut.joueurs}</b> / {statut.max} {statut.max > 1 ? 'joueurs' : 'joueur'}</span>}
          {statut?.boucle && <span className="boucle">{statut.boucle}</span>}
          <p>{statut?.etat === 'hors-ligne' ? `${nomServeur} ne répond pas pour le moment.` : statut?.message}</p>
        </div>
        {occupe && !enJeu
          ? <div className="progression verre">
              <Sablier part={p.part ?? 0.5} occupe anime={anime} voyant={statut?.etat === 'en-ligne' ? 'vert' : 'ambre'} />
              <div>
                <div className="ligne"><strong>{p.libelle}</strong>{pct !== null && <b>{pct}<small> %</small></b>}</div>
                <div className={`barre ${pct === null ? 'infinie' : ''}`} role="progressbar" aria-label={p.libelle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}><i style={{ width: pct === null ? undefined : `${pct}%` }} /></div>
                <div className="ligne petit"><span>{p.detail}</span><span>{p.vitesse > 0 && vitesse(p.vitesse)}{p.etape !== 'lancement' && <button className="lien" onClick={() => void window.destin.annuler()}>Annuler</button>}</span></div>
              </div>
            </div>
          : <div className="lancer">
              <button className="jouer" data-texte={mot} disabled={enJeu || maintenance} onMouseEnter={() => sons.frole()} onClick={() => void jouer()}><span>{mot}</span></button>
              <p className="note">{enJeu ? 'La partie est ouverte.' : maintenance ? 'Le jeu rouvrira à la fin de la maintenance.' : reglages.rejoindre ? 'Tu rejoindras directement le serveur.' : 'Tu arriveras au menu du jeu.'}</p>
            </div>}
      </section>
    </main>
  )
}
