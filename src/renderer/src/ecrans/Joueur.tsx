import { useEffect, useState } from 'react'
import type { MonPersonnage, Profil, TempsJeu } from '../../../commun/types'
import { Personnage, useSkin } from '../composants/Skin'
import { Explorateur } from '../composants/Explorateur'
import { duree } from '../format'
import { appeler, message } from '../pont'
import type { EtatAmis } from './Amis'
import { Dossier } from './Dossier'

interface Props { profil: Profil; perso: MonPersonnage | null; amis: EtatAmis; anime: boolean; occupe: boolean; versAmis(): void; surProfil(p: Profil): void; surDeconnexion(): void }

/** Heures de jeu, et ce que la ville pense de toi. */
const RANGS: [heures: number, nom: string][] = [[0, 'De passage'], [1, 'Une chambre en ville'], [5, 'Une tête connue'], [20, 'Une adresse à Val-Cendre'], [50, 'Une âme de Val-Cendre']]
const SKIN = 'https://www.minecraft.net/msaprofile/mygames/editskin'

const Tuile = ({ nom, valeur, detail }: { nom: string; valeur: string; detail?: string | undefined }): React.JSX.Element => <div className="tuile"><h3>{nom}</h3><strong>{valeur}</strong>{detail && <p>{detail}</p>}</div>

export function Joueur({ profil, perso, amis, anime, occupe, versAmis, surProfil, surDeconnexion }: Props): React.JSX.Element {
  const skin = useSkin(profil.uuid, profil.skin)
  const [parcourir, setParcourir] = useState(false), [neuf, setNeuf] = useState<{ chemin: string; image: string } | null>(null), [fin, setFin] = useState(false), [pose, setPose] = useState(false), [info, setInfo] = useState('')
  const choisir = (chemin: string): void => {
    setInfo(''); setFin(skin?.fin ?? false)
    void appeler(window.destin.apercu(chemin)).then(a => { if (a?.largeur === 64 && (a.hauteur === 64 || a.hauteur === 32)) setNeuf({ chemin, image: a.image }); else setInfo('Un skin est une image PNG de 64 × 64 pixels.') }).catch(e => setInfo(message(e)))
  }
  const poser = (): void => {
    if (!neuf) return
    setPose(true)
    void appeler(window.destin.changerSkin(neuf.chemin, fin)).then(p => { surProfil(p); setNeuf(null); setInfo('Skin changé. En jeu, il apparaît à ta prochaine connexion au serveur.') }).catch(e => setInfo(message(e))).finally(() => setPose(false))
  }
  const [temps, setTemps] = useState<TempsJeu | null>(null)
  const [vue, setVue] = useState<'profil' | 'dossier'>('profil')
  useEffect(() => {
    let vivant = true
    const lire = (): void => { void appeler(window.destin.temps(profil.uuid)).then(t => { if (vivant) setTemps(t) }).catch(() => {}) }
    lire()
    const h = setInterval(lire, 30000)
    return () => { vivant = false; clearInterval(h) }
  }, [profil.uuid, occupe])

  const t = temps ?? { total: 0, parties: 0, longue: 0, derniere: null, semaine: [0, 0, 0, 0, 0, 0, 0] }
  const n = RANGS.findLastIndex(([h]) => t.total >= h * 3600), [de, rang] = RANGS[n]!, suivant = RANGS[n + 1]
  const liste = amis && 'amis' in amis ? amis.amis : null, presents = liste?.filter(a => a.presence !== 'hors-ligne').length ?? 0
  const haut = Math.max(3600, ...t.semaine), semaine = t.semaine.reduce((a, b) => a + b, 0)
  return (
    <main className="page">
      <h1>Espace joueur</h1>
      <div className="espace-moi">
        <Personnage skin={neuf ? { image: neuf.image, fin, ancien: false } : skin} anime={anime} nom={profil.pseudo} />
        <div className="bilan defile">
          <header><h2>{profil.pseudo}</h2><p>{rang}</p>
            <div className="onglets vues"><button aria-pressed={vue === 'profil'} onClick={() => setVue('profil')}>Profil</button><button aria-pressed={vue === 'dossier'} onClick={() => setVue('dossier')}>Dossier RP</button></div></header>
          {vue === 'dossier' ? <Dossier profil={profil} perso={perso} /> : <>
          <div className="tuiles">
            <Tuile nom="Temps de jeu" valeur={duree(t.total)} detail="au total, sur ce PC" />
            <button className="tuile" onClick={versAmis}><h3>Amis</h3><strong>{liste ? liste.length : '…'}</strong><p>{!liste ? 'Voir la page Amis' : presents ? `${presents} en ligne` : 'personne en ligne'}</p></button>
            <Tuile nom="Parties" valeur={String(t.parties)} detail={t.derniere ? `dernière le ${new Date(t.derniere).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : 'pas encore'} />
            <Tuile nom="Plus longue partie" valeur={duree(t.longue)} />
            <Tuile nom="Personnage" valeur={perso?.nom || 'Pas encore créé'} detail={perso?.nom ? undefined : 'à la mairie, en jeu'} />
            <Tuile nom="Vies" valeur={!perso?.viesMax ? '—' : perso.elimine ? 'Aucune' : `${perso.vies} sur ${perso.viesMax}`} detail={perso?.viesMax && perso.boucle ? `boucle ${perso.boucle}` : undefined} />
          </div>
          <div className="suite-moi">
            <section className="tuile"><h3>Cette semaine : {duree(semaine)}</h3>
              <div className="jours">{t.semaine.map((s, i) => {
                const d = new Date(); d.setDate(d.getDate() - 6 + i)
                const nom = d.toLocaleDateString('fr-FR', { weekday: 'long' })
                return <div key={i} title={`${nom} : ${duree(s)}`} role="img" aria-label={`${nom} : ${duree(s)}`}><span><i style={{ height: `${s ? Math.max(6, s / haut * 100) : 0}%` }} /></span>{nom[0]!.toUpperCase()}</div>
              })}</div>
            </section>
            <section className="tuile"><h3>{suivant ? 'Prochaine étape' : 'Dernière étape atteinte'}</h3>
              <strong>{suivant ? suivant[1] : rang}</strong>
              <div className="barre"><i style={{ width: `${suivant ? (t.total / 3600 - de) / (suivant[0] - de) * 100 : 100}%` }} /></div>
              <p>{suivant ? `encore ${duree(suivant[0] * 3600 - t.total)} de jeu` : 'La ville te connaît par cœur.'}</p>
            </section>
          </div>
          </>}
          {neuf ? <div className="essai-skin">
            <h3>Porter ce skin ?</h3>
            <div className="onglets" role="group" aria-label="Forme des bras"><button aria-pressed={!fin} onClick={() => setFin(false)}>Bras larges</button><button aria-pressed={fin} onClick={() => setFin(true)}>Bras fins</button></div>
            <div className="boutons"><button className="plein" disabled={pose} onClick={poser}>{pose ? 'Envoi à Mojang…' : 'Porter ce skin'}</button><button disabled={pose} onClick={() => setNeuf(null)}>Garder l'ancien</button></div>
          </div> : <div className="boutons">
            <button className="plein" onClick={() => setParcourir(true)}>Changer de skin</button>
            <button onClick={() => void window.destin.ouvrirLien(SKIN)}>Sur minecraft.net</button>
            <button disabled={occupe} onClick={surDeconnexion}>Se déconnecter</button>
          </div>}
          {parcourir && <Explorateur usage="skin" streamer={false} choisir={choisir} fermer={() => setParcourir(false)} />}
          <p className="aide" role="status">{info || (occupe ? 'Déconnexion possible une fois le jeu fermé ou l\'installation finie.' : profil.test ? 'Compte de test, sans connexion Microsoft.' : 'Connecté avec Microsoft. Le skin est envoyé à Mojang, pas au staff.')}</p>
        </div>
      </div>
    </main>
  )
}
