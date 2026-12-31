import type { Profil, Progression, Reglages, Statut } from '../../../commun/types'
import { vitesse } from '../format'
import { appeler, message } from '../pont'
import { sons } from '../sons'
import { Tete } from './Tete'

interface Props { profil: Profil; essai: boolean; staff: boolean; nomServeur: string; statut: Statut | null; progression: Progression; reglages: Reglages; anime: boolean; surErreur(t: string): void; versJoueur(): void }

/** Barre du bas, présente sur toutes les pages : qui joue, où en est l'installation, et le bouton Jouer. */
export function Lanceur({ profil, essai, staff, nomServeur, statut, progression: p, reglages, anime, surErreur, versJoueur }: Props): React.JSX.Element {
  const enJeu = p.etape === 'en-jeu', installe = p.etape !== 'repos' && !enJeu, maintenance = statut?.etat === 'maintenance' && !staff
  const pct = p.part === null ? null : Math.floor(p.part * 100)
  const jouer = async (): Promise<void> => { sons.claquer(); try { await appeler(window.destin.jouer()) } catch (e) { surErreur(message(e)) } }
  const note = essai ? enJeu ? 'Fausse partie : elle se ferme toute seule.' : 'Mode test : « Jouer » montre un faux lancement.' : enJeu ? 'La partie est ouverte.' : maintenance ? 'Le jeu rouvrira à la fin de la maintenance.' : reglages.rejoindre ? `Tu rejoindras directement ${nomServeur}.` : 'Tu arriveras au menu du jeu.'
  return (
    <section className="lanceur" aria-label="Lancement du jeu">
      <button className="identite" onClick={versJoueur} title="Espace joueur"><Tete profil={profil} anime={anime} /><span><strong>{profil.pseudo}</strong><small>{profil.test ? 'Compte de test' : 'Compte Minecraft'}</small></span></button>
      {installe
        ? <div className="progression">
            <div className="ligne"><strong>{p.libelle}</strong>{pct !== null && <b>{pct} %</b>}</div>
            <div className={`barre ${pct === null ? 'infinie' : ''}`} role="progressbar" aria-label={p.libelle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}><i style={{ width: pct === null ? undefined : `${pct}%` }} /></div>
            <div className="ligne petit"><span>{p.detail}</span><span>{p.vitesse > 0 && vitesse(p.vitesse)}</span></div>
          </div>
        : <p className="note">{note}</p>}
      {installe
        ? <button className="jouer annuler" disabled={p.etape === 'lancement'} onClick={() => void window.destin.annuler()}><span>{p.etape === 'lancement' ? 'OUVERTURE' : 'ANNULER'}</span></button>
        : <button className="jouer" disabled={enJeu || maintenance} onMouseEnter={() => sons.frole()} onClick={() => void jouer()}><span>{enJeu ? 'EN JEU' : 'JOUER'}</span></button>}
    </section>
  )
}
