import { useEffect, useRef, useState } from 'react'
import type { Machine, Reglages } from '../../../commun/types'
import { appeler, message } from '../pont'

interface Props { reglages: Reglages; machine: Machine; occupe: boolean; surChange(r: Reglages): Promise<void>; fermer(): void; surErreur(t: string): void }

const TAILLES: [number, number][] = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440]]

export function Parametres({ reglages: r, machine: m, occupe, surChange, fermer, surErreur }: Props): React.JSX.Element {
  const dialogue = useRef<HTMLDialogElement>(null)
  const [ram, setRam] = useState(r.ramGo)
  const [info, setInfo] = useState('')
  useEffect(() => { dialogue.current?.showModal() }, [])
  const changer = (x: Partial<Reglages>): void => { void surChange({ ...r, ...x }).catch(e => surErreur(message(e))) }
  const faire = async (f: () => Promise<string>): Promise<void> => { try { setInfo(await f()) } catch (e) { setInfo(message(e)) } }
  const taille = `${r.largeur}x${r.hauteur}`
  const conseil = ram < 3 ? 'Trop peu : le jeu risque de saccader.' : ram > m.ramConseilleeGo + 2 ? 'Plus que nécessaire : garde de la place pour Windows et le vocal.' : ram === m.ramConseilleeGo ? 'Valeur conseillée pour ton PC.' : `Conseillé pour ton PC : ${m.ramConseilleeGo} Go.`
  const Case = ({ nom, cle, aide }: { nom: string; cle: 'pleinEcran' | 'rejoindre' | 'sons' | 'animations'; aide?: string }): React.JSX.Element =>
    <label className="case"><input type="checkbox" checked={r[cle]} onChange={e => changer({ [cle]: e.target.checked })} /><span>{nom}{aide && <small>{aide}</small>}</span></label>

  return (
    <dialog ref={dialogue} className="parametres" aria-labelledby="titre-parametres" onClose={fermer} onClick={e => { if (e.target === dialogue.current) dialogue.current.close() }}>
      <div className="contenu">
        <header><h2 id="titre-parametres">Paramètres</h2><button className="icone" aria-label="Fermer les paramètres" onClick={() => dialogue.current?.close()}>✕</button></header>
        <section>
          <h3>Mémoire du jeu</h3>
          <div className="ram"><input type="range" aria-label="Mémoire du jeu en gigaoctets" min={m.ramMinGo} max={m.ramMaxGo} step={0.5} value={ram} style={{ '--rempli': `${(ram - m.ramMinGo) / (m.ramMaxGo - m.ramMinGo) * 100}%` } as React.CSSProperties}
            onChange={e => setRam(Number(e.target.value))} onPointerUp={() => changer({ ramGo: ram })} onKeyUp={() => changer({ ramGo: ram })} onBlur={() => { if (ram !== r.ramGo) changer({ ramGo: ram }) }} /><output>{String(ram).replace('.', ',')} Go</output></div>
          <p className="aide">{conseil} Ton PC a {m.ramTotaleGo} Go.</p>
        </section>
        <section>
          <h3>Affichage</h3>
          <Case nom="Plein écran" cle="pleinEcran" />
          <label className="champ">Taille de la fenêtre
            <select value={taille} disabled={r.pleinEcran} onChange={e => { const [largeur, hauteur] = e.target.value.split('x').map(Number); changer({ largeur, hauteur }) }}>
              {!TAILLES.some(t => t.join('x') === taille) && <option value={taille}>{r.largeur} × {r.hauteur}</option>}
              {TAILLES.map(([l, h]) => <option key={l} value={`${l}x${h}`}>{l} × {h}</option>)}
            </select>
          </label>
        </section>
        <section>
          <h3>Lancement</h3>
          <Case nom="Rejoindre le serveur directement" cle="rejoindre" />
          <label className="case"><input type="checkbox" checked={r.apresLancement === 'masquer'} onChange={e => changer({ apresLancement: e.target.checked ? 'masquer' : 'garder' })} /><span>Masquer le launcher pendant la partie</span></label>
        </section>
        <section>
          <h3>Ambiance du launcher</h3>
          <Case nom="Sons" cle="sons" />
          <Case nom="Animations" cle="animations" aide="Fond, sablier et glitchs au survol." />
        </section>
        <section>
          <h3>Java 21</h3>
          <p className="chemin">{r.java || 'Fourni et mis à jour par le launcher'}</p>
          <div className="boutons">
            <button onClick={() => void faire(async () => { const j = await appeler(window.destin.choisirJava()); if (j) await surChange({ ...r, java: j }); return '' })}>Choisir un autre Java</button>
            {r.java && <button onClick={() => changer({ java: '' })}>Revenir au Java fourni</button>}
          </div>
        </section>
        <section>
          <h3>Fichiers du jeu</h3>
          <div className="boutons">
            <button onClick={() => void window.destin.ouvrirDossier()}>Ouvrir le dossier</button>
            <button disabled={occupe} onClick={() => { dialogue.current?.close(); void appeler(window.destin.reparer()).catch(e => surErreur(message(e))) }}>Réparer</button>
            <button disabled={occupe} onClick={() => void faire(async () => `${(await appeler(window.destin.viderCache()) / 1e6).toFixed(0)} Mo libérés`)}>Vider le cache</button>
          </div>
          <p className="aide" role="status">{info || '« Réparer » revérifie chaque fichier. Tes réglages du jeu sont gardés.'}</p>
        </section>
      </div>
    </dialog>
  )
}