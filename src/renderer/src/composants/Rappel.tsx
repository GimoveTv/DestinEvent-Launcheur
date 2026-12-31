import { useEffect, useState } from 'react'
import { appeler } from '../pont'

interface Props { streamer: boolean; basculerStreamer(): void; fini(): void; jamais(): void }

/** Aide-mémoire affiché pendant que le jeu se prépare. Il n'arrête rien. */
export function Rappel({ streamer, basculerStreamer, fini, jamais }: Props): React.JSX.Element {
  const [faits, setFaits] = useState({ micro: false, parler: false, pack: false })
  useEffect(() => { void appeler(window.destin.etatJeu()).then(e => setFaits(f => ({ ...f, pack: f.pack || e.packActif }))).catch(() => {}) }, [])
  useEffect(() => { if (faits.micro && faits.parler && faits.pack) { const h = setTimeout(fini, 500); return () => clearTimeout(h) } return undefined }, [faits, fini])
  const ligne = (k: keyof typeof faits, t: string): React.JSX.Element => <label><input type="checkbox" checked={faits[k]} onChange={e => setFaits({ ...faits, [k]: e.target.checked })} />{t}</label>
  return (
    <div className="rappel" role="group" aria-label="Avant d'entrer">
      <h2>Avant d'entrer</h2>
      {ligne('micro', 'Micro branché')}
      {ligne('parler', 'Touche pour parler réglée')}
      {ligne('pack', 'Pack de ressources activé')}
      <label className="si-besoin"><input type="checkbox" checked={streamer} onChange={basculerStreamer} />Mode streamer, si tu es en direct</label>
      <div className="boutons"><button className="plein" onClick={fini}>Je suis prêt</button><button className="lien" onClick={jamais}>Ne plus afficher</button></div>
    </div>
  )
}