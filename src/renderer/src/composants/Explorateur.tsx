import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Apercu, Entree, Lieu, Vue } from '../../../commun/types'
import { USAGES, type Usage } from '../../../commun/usages'
import { poids } from '../format'
import { appeler, message } from '../pont'
import { Icone } from './Icone'

interface Props { usage: Usage; streamer: boolean; choisir(chemin: string): void; fermer(): void }
type Tri = 'nom' | 'date' | 'taille'

/** Dossier ouvert en premier, puis le dernier visité pour chaque usage. */
const DEPART: Record<Usage, string[]> = { java: ['Java'], skin: ['Téléchargements'], piece: ['Screenshots'], reglages: ['Documents'], dossier: ['Documents'] }
const derniers = new Map<Usage, string>()
const quand = (ms: number): string => new Date(ms).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const extension = (n: string): string => n.slice(n.lastIndexOf('.') + 1).toLowerCase()

/** L'explorateur du launcher. Il ne montre que ce qui peut être choisi ; le processus principal vérifie encore le choix. */
export function Explorateur({ usage, streamer, choisir, fermer }: Props): React.JSX.Element {
  const u = USAGES[usage], extensions: readonly string[] = u.extensions, dossier = !extensions.length
  const boite = useRef<HTMLDialogElement>(null), tour = useRef(0)
  const [lieux, setLieux] = useState<Lieu[]>([]), [vue, setVue] = useState<Vue | null>(null), [visites, setVisites] = useState<string[]>([])
  const [erreur, setErreur] = useState(''), [mot, setMot] = useState(''), [ext, setExt] = useState(''), [tri, setTri] = useState<Tri>('nom')
  const [choisi, setChoisi] = useState<Entree | null>(null), [apercu, setApercu] = useState<Apercu | null>(null)
  const [visible, setVisible] = useState(!streamer)

  const ouvrir = useCallback(async (chemin: string, retour = false): Promise<void> => {
    const n = ++tour.current
    try {
      const v = await appeler(window.destin.explorer(usage, chemin))
      if (n !== tour.current) return
      setVue(avant => { if (avant && !retour && avant.chemin !== v.chemin) setVisites(l => [...l.slice(-30), avant.chemin]); return v })
      setErreur(''); setMot(''); setChoisi(null)
      derniers.set(usage, v.chemin)
    } catch (e) { if (n === tour.current) setErreur(message(e)) }
  }, [usage])
  useEffect(() => {
    boite.current?.showModal()
    boite.current?.focus()
    void appeler(window.destin.raccourcis(usage)).then(l => {
      setLieux(l)
      const d = derniers.get(usage) ?? l.find(x => DEPART[usage].some(n => x.nom.startsWith(n)))?.chemin ?? l[0]?.chemin
      if (d) void ouvrir(d)
    }).catch(e => setErreur(message(e)))
  }, [usage, ouvrir])
  useEffect(() => {
    setApercu(null)
    if (!choisi) return
    let vivant = true
    void appeler(window.destin.apercu(choisi.chemin)).then(a => { if (vivant) setApercu(a) }).catch(() => {})
    return () => { vivant = false }
  }, [choisi])

  const vues = useMemo(() => {
    const m = mot.trim().toLowerCase()
    return (vue?.entrees ?? []).filter(e => (!m || e.nom.toLowerCase().includes(m)) && (!ext || e.dossier || extension(e.nom).replace('jpeg', 'jpg') === ext))
      .sort((a, b) => Number(b.dossier) - Number(a.dossier) || (tri === 'date' ? b.date - a.date : tri === 'taille' ? b.taille - a.taille : 0) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }))
  }, [vue, mot, ext, tri])
  const finir = (c: string): void => { boite.current?.close(); choisir(c) }
  const autrement = (): void => { void appeler(window.destin.choisirAutrement(usage)).then(c => { if (c) finir(c) }).catch(e => setErreur(message(e))) }
  const reculer = (): void => { const c = visites.at(-1); if (c) { setVisites(l => l.slice(0, -1)); void ouvrir(c, true) } }
  const lieu = lieux.reduce<Lieu | null>((g, x) => vue && (vue.chemin + '\\').toLowerCase().startsWith(x.chemin.replace(/\\$/, '').toLowerCase() + '\\') && x.chemin.length > (g?.chemin.length ?? 0) ? x : g, null)
  const colonne = (t: Tri, nom: string): React.JSX.Element => <button type="button" aria-pressed={tri === t} onClick={() => setTri(t)}>{nom}</button>

  // Hors de la page : ni ses styles ni ses formulaires ne le concernent.
  return createPortal(
    <dialog ref={boite} className="explorateur" tabIndex={-1} aria-label={u.titre} onClose={fermer}>
      <div className="ex-cadre">
        <header className="ex-tete"><div><h2>{u.titre}</h2><p>{u.aide}</p></div><button type="button" className="croix" aria-label="Fermer l'explorateur" onClick={() => boite.current?.close()}><Icone nom="fermer" /></button></header>
        <nav className="ex-lieux defile" aria-label="Raccourcis">{lieux.map(x => <button type="button" key={x.chemin} aria-current={x === lieu} onClick={() => void ouvrir(x.chemin)}><Icone nom="dossier" />{x.nom}</button>)}</nav>
        <section className="ex-liste">
          <div className="ex-outils">
            <button type="button" className="ex-retour" aria-label="Dossier précédent" disabled={!visites.length} onClick={reculer}><Icone nom="retour" /></button>
            <nav className="ex-fil" aria-label="Fil d'Ariane">{vue?.fil.map((x, i) => <button type="button" key={x.chemin} aria-current={i === vue.fil.length - 1 ? 'location' : undefined} onClick={() => void ouvrir(x.chemin)}>{x.nom}</button>)}</nav>
            <input type="search" aria-label="Chercher dans ce dossier" placeholder="Chercher" value={mot} onChange={e => setMot(e.target.value)} />
          </div>
          {extensions.length > 1 && <div className="ex-types" role="group" aria-label="Type de fichier">{['', ...extensions.filter(x => x !== 'jpeg')].map(x => <button type="button" key={x} aria-pressed={ext === x} onClick={() => setExt(x)}>{x ? x.toUpperCase() : 'Tous'}</button>)}</div>}
          {!visible ? <div className="ex-vide"><p>Mode streamer : tes dossiers sont cachés.</p><button type="button" onClick={() => setVisible(true)}>Afficher quand même</button></div>
            : erreur ? <div className="ex-vide" role="alert"><p>{erreur}</p><button type="button" onClick={autrement}>Ouvrir le sélecteur de Windows</button>{vue && <button type="button" onClick={() => setErreur('')}>Revenir au dossier</button>}</div>
              : <><div className="ex-colonnes">{colonne('nom', 'Nom')}{colonne('date', 'Modifié')}{colonne('taille', 'Taille')}</div>
                <div className="ex-lignes defile">
                  {vues.map(e => <button type="button" key={e.chemin} className={e.dossier ? 'ex-dossier' : ''} aria-pressed={e.dossier ? undefined : choisi?.chemin === e.chemin} onClick={() => { if (e.dossier) void ouvrir(e.chemin); else setChoisi(e) }} onDoubleClick={() => { if (!e.dossier) finir(e.chemin) }}>
                    <Icone nom={e.dossier ? 'dossier' : 'fichier'} /><span>{e.nom}</span><time>{quand(e.date)}</time><small>{e.dossier ? '' : poids(e.taille)}</small></button>)}
                  {vue && !vues.length && <p className="ex-vide">{mot || ext ? 'Rien ne correspond à ta recherche.' : dossier ? 'Aucun sous-dossier. Tu peux choisir celui-ci.' : 'Rien à choisir dans ce dossier.'}</p>}
                  {vue?.coupe && <p className="ex-note">Dossier très rempli : seule une partie est montrée. Utilise la recherche ou un sous-dossier.</p>}
                </div></>}
        </section>
        {!dossier && <aside className="ex-apercu" aria-live="polite">{choisi && visible ? <>
          <div className={apercu && Math.max(apercu.largeur, apercu.hauteur) <= 128 ? 'ex-image pixels' : 'ex-image'}>{apercu ? <img src={apercu.image} alt="" /> : <Icone nom="fichier" />}</div>
          <strong>{choisi.nom}</strong><dl><dt>Taille</dt><dd>{poids(choisi.taille)}</dd><dt>Modifié</dt><dd>{quand(choisi.date)}</dd>{apercu && <><dt>Image</dt><dd>{apercu.largeur} × {apercu.hauteur}</dd></>}</dl></> : <p>Choisis un fichier pour voir son aperçu.</p>}</aside>}
        <footer className="ex-pied"><p>{dossier ? vue?.fil.at(-1)?.nom : choisi?.nom}</p><button type="button" onClick={() => boite.current?.close()}>Annuler</button><button type="button" className="plein" disabled={dossier ? !vue || !!erreur || !visible : !choisi} onClick={() => finir(dossier ? vue!.chemin : choisi!.chemin)}>{dossier ? 'Choisir ce dossier' : 'Choisir'}</button></footer>
      </div>
    </dialog>, document.body)
}
