import { useEffect, useRef, useState } from 'react'
import type { Machine, Reglages } from '../../../commun/types'
import { appeler, message } from '../pont'

interface Props { reglages: Reglages; machine: Machine; occupe: boolean; surChange(r: Reglages): Promise<void>; fermer(): void; surErreur(t: string): void }

const TAILLES: [number, number][] = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440]]
const ONGLETS = ['Performances', 'Affichage', 'Lancement', 'Ambiance', 'Fichiers'] as const

function Bascule({ nom, aide, active, changer }: { nom: string; aide: string; active: boolean; changer(v: boolean): void }): React.JSX.Element {
  return <label className="bascule large"><span>{nom}<small>{aide}</small></span><input type="checkbox" checked={active} onChange={e => changer(e.target.checked)} /><i /></label>
}

export function Parametres({ reglages: r, machine: m, occupe, surChange, fermer, surErreur }: Props): React.JSX.Element {
  const dialogue = useRef<HTMLDialogElement>(null)
  const [onglet, setOnglet] = useState<(typeof ONGLETS)[number]>('Performances')
  const [ram, setRam] = useState(r.ramGo)
  const [info, setInfo] = useState('')
  useEffect(() => { dialogue.current?.showModal() }, [])
  const changer = (x: Partial<Reglages>): void => { void surChange({ ...r, ...x }).catch(e => surErreur(message(e))) }
  const faire = async (f: () => Promise<string>): Promise<void> => { try { setInfo(await f()) } catch (e) { setInfo(message(e)) } }
  const taille = `${r.largeur}x${r.hauteur}`
  const conseil = ram < 3 ? 'Trop peu : le jeu risque de saccader.' : ram > m.ramConseilleeGo + 2 ? 'Plus que nécessaire : garde de la place pour Windows et le vocal.' : ram === m.ramConseilleeGo ? 'Valeur conseillée pour ton PC.' : `Conseillé pour ton PC : ${m.ramConseilleeGo} Go.`
  const place = (v: number): string => `${(v - m.ramMinGo) / (m.ramMaxGo - m.ramMinGo) * 100}%`
  const poser = (): void => { if (ram !== r.ramGo) changer({ ramGo: ram }) }

  return (
    <dialog ref={dialogue} className="parametres verre" aria-labelledby="titre-parametres" onClose={fermer} onClick={e => { if (e.target === dialogue.current) dialogue.current.close() }}>
      <div className="contenu">
        <nav aria-label="Rubriques">
          <h2 id="titre-parametres">Paramètres</h2>
          {ONGLETS.map(o => <button key={o} aria-current={o === onglet} onClick={() => { setOnglet(o); setInfo('') }}>{o}</button>)}
        </nav>
        <section key={onglet} aria-label={onglet}>
          <button className="icone" aria-label="Fermer les paramètres" onClick={() => dialogue.current?.close()}><svg viewBox="0 0 16 16"><path className="trait" d="M4 4l8 8M12 4l-8 8" /></svg></button>
          <h3>{onglet}</h3>
          {onglet === 'Performances' && <>
            <div className="ram">
              <label htmlFor="ram">Mémoire donnée au jeu</label><output htmlFor="ram">{String(ram).replace('.', ',')}<small> Go</small></output>
              <div className="piste" style={{ '--rempli': place(ram), '--conseil': place(m.ramConseilleeGo) } as React.CSSProperties}>
                <input id="ram" type="range" min={m.ramMinGo} max={m.ramMaxGo} step={0.5} value={ram} onChange={e => setRam(Number(e.target.value))} onPointerUp={poser} onKeyUp={poser} onBlur={poser} /><i title="Valeur conseillée" />
              </div>
            </div>
            <p className="aide">{conseil} Ton PC a {m.ramTotaleGo} Go.</p>
            {ram !== m.ramConseilleeGo && <button onClick={() => { setRam(m.ramConseilleeGo); changer({ ramGo: m.ramConseilleeGo }) }}>Prendre la valeur conseillée</button>}
          </>}
          {onglet === 'Affichage' && <>
            <Bascule nom="Plein écran" aide="Le jeu s'ouvre sur tout l'écran." active={r.pleinEcran} changer={v => changer({ pleinEcran: v })} />
            <fieldset disabled={r.pleinEcran}><legend>Taille de la fenêtre du jeu</legend>
              <div className="tailles">{[...(TAILLES.some(t => t.join('x') === taille) ? [] : [[r.largeur, r.hauteur] as [number, number]]), ...TAILLES].map(([l, h]) =>
                <button key={`${l}x${h}`} aria-pressed={taille === `${l}x${h}`} onClick={() => changer({ largeur: l, hauteur: h })}>{l} × {h}</button>)}</div>
            </fieldset>
          </>}
          {onglet === 'Lancement' && <>
            <Bascule nom="Rejoindre le serveur directement" aide="Sinon, tu arrives au menu du jeu." active={r.rejoindre} changer={v => changer({ rejoindre: v })} />
            <Bascule nom="Masquer le launcher pendant la partie" aide="Il revient quand tu quittes le jeu." active={r.apresLancement === 'masquer'} changer={v => changer({ apresLancement: v ? 'masquer' : 'garder' })} />
          </>}
          {onglet === 'Ambiance' && <>
            <Bascule nom="Sons" aide="Bourdonnement, tic-tac et bruits du launcher." active={r.sons} changer={v => changer({ sons: v })} />
            <Bascule nom="Animations" aide="Ville, cendre et glitchs. À couper sur un PC modeste." active={r.animations} changer={v => changer({ animations: v })} />
          </>}
          {onglet === 'Fichiers' && <>
            <h4>Java 21</h4>
            <p className="chemin">{r.java || 'Fourni et mis à jour par le launcher'}</p>
            <div className="boutons">
              <button onClick={() => void faire(async () => { const j = await appeler(window.destin.choisirJava()); if (j) await surChange({ ...r, java: j }); return '' })}>Choisir un autre Java</button>
              {r.java && <button onClick={() => changer({ java: '' })}>Revenir au Java fourni</button>}
            </div>
            <h4>Fichiers du jeu</h4>
            <div className="boutons">
              <button onClick={() => void window.destin.ouvrirDossier()}>Ouvrir le dossier</button>
              <button disabled={occupe} onClick={() => { dialogue.current?.close(); void appeler(window.destin.reparer()).catch(e => surErreur(message(e))) }}>Réparer</button>
              <button disabled={occupe} onClick={() => void faire(async () => `${(await appeler(window.destin.viderCache()) / 1e6).toFixed(0)} Mo libérés`)}>Vider le cache</button>
            </div>
            <p className="aide" role="status">{info || '« Réparer » revérifie chaque fichier. Tes réglages du jeu sont gardés.'}</p>
          </>}
        </section>
      </div>
    </dialog>
  )
}
