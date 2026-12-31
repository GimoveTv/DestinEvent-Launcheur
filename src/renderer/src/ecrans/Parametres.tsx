import { useEffect, useState } from 'react'
import { pourLeDirect } from '../../../commun/masque'
import { PRESETS, presetActif, valeursPreset, type Preset } from '../../../commun/presets'
import type { Integrite, Machine, MiseAJour, Reglages } from '../../../commun/types'
import type { Usage } from '../../../commun/usages'
import { Explorateur } from '../composants/Explorateur'
import { appeler, message } from '../pont'
import { APropos } from './APropos'
import { MonPc } from './MonPc'

interface Props { reglages: Reglages; machine: Machine; maj: MiseAJour; version: string; site: string; occupe: boolean; essai: boolean; essayer(): void; surChange(r: Reglages): Promise<void>; surImport(r: Reglages): void; surErreur(t: string): void }

const TAILLES: [number, number][] = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1440]]
const ONGLETS = ['Performances', 'Affichage', 'Lancement', 'Ambiance', 'Alertes et Discord', 'Mon PC', 'Fichiers', 'À propos'] as const

function Bascule({ nom, aide, active, changer }: { nom: string; aide: string; active: boolean; changer(v: boolean): void }): React.JSX.Element {
  return <label className="bascule large"><span>{nom}<small>{aide}</small></span><input type="checkbox" checked={active} onChange={e => changer(e.target.checked)} /><i /></label>
}

export function Parametres({ reglages: r, machine: m, maj, version, site, occupe, essai, essayer, surChange, surImport, surErreur }: Props): React.JSX.Element {
  const [onglet, setOnglet] = useState<(typeof ONGLETS)[number]>('Performances')
  const [ram, setRam] = useState(r.ramGo)
  const [volume, setVolume] = useState(r.volume)
  useEffect(() => setVolume(r.volume), [r.volume]) // réglé aussi depuis la barre de titre
  const [info, setInfo] = useState(''), [parcourir, setParcourir] = useState<Usage | null>(null)
  const [controle, setControle] = useState<Integrite | null | 'cours'>(null), preset = presetActif(r, m)
  useEffect(() => setRam(r.ramGo), [r.ramGo])
  const controler = (): void => { setControle('cours'); void faire(async () => { try { const i = await appeler(window.destin.controler()); setControle(i); return i ? '' : 'Le jeu n\'est pas encore installé.' } catch (e) { setControle(null); throw e } }) }
  const changer = (x: Partial<Reglages>): void => { void surChange({ ...r, ...x }).catch(e => surErreur(message(e))) }
  const faire = async (f: () => Promise<string>): Promise<void> => { try { setInfo(await f()) } catch (e) { setInfo(message(e)) } }
  const choisi = (chemin: string): void => void faire(async () => {
    if (parcourir === 'java') { await surChange({ ...r, java: chemin }); return 'Java choisi.' }
    if (parcourir === 'dossier') return `Réglages exportés dans « ${await appeler(window.destin.exporterReglages(chemin))} ».`
    surImport(await appeler(window.destin.importerReglages(chemin)))
    return 'Réglages importés.'
  })
  const taille = `${r.largeur}x${r.hauteur}`
  const conseil = ram < 3 ? 'Trop peu : le jeu risque de saccader.' : ram > m.ramConseilleeGo + 2 ? 'Plus que nécessaire : garde de la place pour Windows et le vocal.' : ram === m.ramConseilleeGo ? 'Valeur conseillée pour ton PC.' : `Conseillé pour ton PC : ${m.ramConseilleeGo} Go.`
  const place = (v: number): string => `${(v - m.ramMinGo) / (m.ramMaxGo - m.ramMinGo) * 100}%`
  const poser = (): void => { if (ram !== r.ramGo) changer({ ramGo: ram }) }
  const poserVolume = (): void => { if (volume !== r.volume) changer({ volume }) }

  return (
    <main className="page parametres">
      <h1>Paramètres</h1>
      <div className="contenu">
        <nav aria-label="Rubriques">
          {ONGLETS.map(o => <button key={o} aria-current={o === onglet} onClick={() => { setOnglet(o); setInfo('') }}>{o}</button>)}
        </nav>
        <section key={onglet} className="defile" aria-label={onglet}>
          <h3>{onglet}</h3>
          {onglet === 'Performances' && <>
            <div className="presets" role="group" aria-label="Profils de lancement">{(Object.keys(PRESETS) as Preset[]).map(p => <button key={p} aria-pressed={preset === p} onClick={() => changer(valeursPreset(p, m))}><strong>{PRESETS[p].nom}</strong><small>{PRESETS[p].aide}</small></button>)}</div>
            <div className="ram">
              <label htmlFor="ram">Mémoire donnée au jeu</label><output htmlFor="ram">{String(ram).replace('.', ',')}<small> Go</small></output>
              <div className="piste" style={{ '--rempli': place(ram), '--conseil': place(m.ramConseilleeGo) } as React.CSSProperties}>
                <input id="ram" type="range" min={m.ramMinGo} max={m.ramMaxGo} step={0.5} value={ram} onChange={e => setRam(Number(e.target.value))} onPointerUp={poser} onKeyUp={poser} onBlur={poser} /><i title="Valeur conseillée" />
              </div>
            </div>
            <p className="aide">{conseil} Ton PC a {m.ramTotaleGo} Go.</p>
            {ram !== m.ramConseilleeGo && <button onClick={() => { setRam(m.ramConseilleeGo); changer({ ramGo: m.ramConseilleeGo }) }}>Prendre la valeur conseillée</button>}
            <Bascule nom="Limiter la distance de vue" aide="Six chunks au lieu de ton réglage. Le plus efficace quand le jeu saccade." active={r.distance > 0} changer={v => changer({ distance: v ? 6 : 0 })} />
          </>}
          {onglet === 'Affichage' && <>
            <Bascule nom="Plein écran" aide="Le jeu s'ouvre sur tout l'écran." active={r.pleinEcran} changer={v => changer({ pleinEcran: v })} />
            <fieldset disabled={r.pleinEcran}><legend>Taille de la fenêtre du jeu</legend>
              <div className="tailles">{[...(TAILLES.some(t => t.join('x') === taille) ? [] : [[r.largeur, r.hauteur] as [number, number]]), ...TAILLES].map(([l, h]) =>
                <button key={`${l}x${h}`} aria-pressed={taille === `${l}x${h}`} onClick={() => changer({ largeur: l, hauteur: h })}>{l} × {h}</button>)}</div>
            </fieldset>
            <Bascule nom="Mode streamer" aide="Cache tes messages, les adresses IP, les chemins de ton PC et le panel staff." active={r.streamer} changer={v => changer({ streamer: v })} />
            <Bascule nom="Accès Panel Staff" aide="Réservé à l'équipe de l'événement." active={r.accesStaff} changer={v => changer({ accesStaff: v })} />
            {r.accesStaff && <><p className="aide">Le panel s'ouvre dans sa propre fenêtre et te garde connecté : ton mot de passe staff n'est demandé que la première fois. Sur un PC partagé, clique sur « Se déconnecter » dans le panel.</p>
              <div className="boutons"><button className="plein" onClick={() => void appeler(window.destin.ouvrirPanel()).catch(e => surErreur(message(e)))}>Ouvrir le panel</button></div>
              <h4>Mode test</h4>
              <p className="aide">Un faux joueur et de faux amis qui répondent, pour voir chaque écran. Rien n'est envoyé au site, rien n'est installé, et ton compte reste connecté.</p>
              {essai ? <p className="aide">Il est ouvert. « Quitter le test », en haut, te rend ton compte.</p> : <div className="boutons"><button disabled={occupe} onClick={essayer}>Essayer avec un compte de test</button></div>}</>}
          </>}
          {onglet === 'Lancement' && <>
            <Bascule nom="Rejoindre le serveur directement" aide="Sinon, tu arrives au menu du jeu." active={r.rejoindre} changer={v => changer({ rejoindre: v })} />
            <Bascule nom="Masquer le launcher pendant la partie" aide="Il revient quand tu quittes le jeu." active={r.apresLancement === 'masquer'} changer={v => changer({ apresLancement: v ? 'masquer' : 'garder' })} />
            <Bascule nom="Télécharger le jeu en avance" aide="Une nouvelle version des mods arrive avant la session, sans attendre la foule." active={r.avance} changer={v => changer({ avance: v })} />
            <Bascule nom="Aide-mémoire avant d'entrer" aide="Micro, touche pour parler, pack de ressources. Il n'arrête jamais le lancement." active={r.rappel} changer={v => changer({ rappel: v })} />
            <Bascule nom="Logs détaillés" aide="Pour chercher un bug avec le staff." active={r.logsDetailles} changer={v => changer({ logsDetailles: v })} />
          </>}
          {onglet === 'Ambiance' && <>
            <Bascule nom="Sons" aide="Musique de fond et bruits du launcher. Coupés pendant le jeu." active={r.sons} changer={v => changer({ sons: v })} />
            <fieldset disabled={!r.sons} className="volume"><label htmlFor="volume">Volume</label><output htmlFor="volume">{volume} %</output>
              <input id="volume" type="range" min={0} max={100} step={5} value={volume} style={{ '--rempli': `${volume}%` } as React.CSSProperties} onChange={e => setVolume(Number(e.target.value))} onPointerUp={poserVolume} onKeyUp={poserVolume} onBlur={poserVolume} /></fieldset>
            <Bascule nom="Animations" aide="Ville, cendre et glitchs. À couper sur un PC modeste." active={r.animations} changer={v => changer({ animations: v })} />
          </>}
          {onglet === 'Alertes et Discord' && <>
            <Bascule nom="Notifications Windows" aide="Demande d'ami, message, ouverture du serveur, annonce du staff. Seulement quand le launcher est réduit." active={r.notifications} changer={v => changer({ notifications: v })} />
            <Bascule nom="Activité sur ton profil Discord" aide="« Dans le launcher » ou « Sur DestinEvent » avec le numéro de ta boucle. Jamais l'endroit où tu es." active={r.discord} changer={v => changer({ discord: v })} />
            <p className="aide">Discord doit être ouvert sur ce PC, avec le partage d'activité permis dans ses réglages.</p>
          </>}
          {onglet === 'Mon PC' && <MonPc occupe={occupe} />}
          {onglet === 'Fichiers' && <>
            <h4>Java 21</h4>
            <p className="chemin">{(r.streamer ? pourLeDirect(r.java) : r.java) || 'Fourni et mis à jour par le launcher'}</p>
            <div className="boutons">
              <button onClick={() => setParcourir('java')}>Choisir un autre Java</button>
              {r.java && <button onClick={() => changer({ java: '' })}>Revenir au Java fourni</button>}
            </div>
            <h4>Réglages du launcher</h4>
            <div className="boutons">
              <button onClick={() => setParcourir('dossier')}>Exporter mes réglages</button>
              <button onClick={() => setParcourir('reglages')}>Importer des réglages</button>
            </div>
            <h4>Fichiers du jeu</h4>
            <div className="boutons">
              <button onClick={() => void window.destin.ouvrirDossier()}>Ouvrir le dossier</button>
              <button disabled={occupe || controle === 'cours'} onClick={controler}>{controle === 'cours' ? 'Vérification…' : 'Vérifier les fichiers'}</button>
              <button className={controle && controle !== 'cours' && controle.abimes.length + controle.base ? 'plein' : ''} disabled={occupe} onClick={() => { setControle(null); void appeler(window.destin.reparer()).catch(e => surErreur(message(e))) }}>Réparer l'instance</button>
              <button disabled={occupe} onClick={() => void faire(async () => `${(await appeler(window.destin.viderCache()) / 1e6).toFixed(0)} Mo libérés`)}>Vider le cache</button>
            </div>
            <p className="aide" role="status">{info || (controle && controle !== 'cours' ? !controle.abimes.length && !controle.base && !controle.enTrop.length ? `Les ${controle.total} fichiers du pack sont intacts.` : '« Réparer l\'instance » ne reprend que ce qui est abîmé, et met de côté les mods en trop.' : '« Réparer l\'instance » relit tout et ne retélécharge que les fichiers abîmés. Tes réglages du jeu sont gardés.')}</p>
            {controle && controle !== 'cours' && controle.abimes.length + controle.base + controle.enTrop.length > 0 && <ul className="constat">
              {controle.abimes.map(a => <li key={a.chemin}><b>{a.raison === 'absent' ? 'Absent' : 'Abîmé'}</b>{a.chemin}</li>)}
              {controle.base > 0 && <li><b>Abîmé</b>{controle.base} fichier{controle.base > 1 ? 's' : ''} de Minecraft ou de NeoForge</li>}
              {controle.enTrop.map(c => <li key={c}><b>Non autorisé</b>{c}</li>)}
            </ul>}
          </>}
          {onglet === 'À propos' && <APropos version={version} site={site} maj={maj} occupe={occupe} surErreur={surErreur} />}
        </section>
      </div>
      {parcourir && <Explorateur usage={parcourir} streamer={r.streamer} choisir={choisi} fermer={() => setParcourir(null)} />}
    </main>
  )
}
