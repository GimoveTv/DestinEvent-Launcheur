import { useState } from 'react'
import type { Point } from '../../../commun/types'
import { appeler, message } from '../pont'

const NOMS = { vert: 'Bon', orange: 'À surveiller', rouge: 'À régler' } as const

/** Diagnostic en un clic. Rien ne quitte ce PC. */
export function MonPc({ occupe }: { occupe: boolean }): React.JSX.Element {
  const [points, setPoints] = useState<Point[] | null>(null), [cours, setCours] = useState(false), [erreur, setErreur] = useState('')
  const verifier = async (): Promise<void> => { setCours(true); setErreur(''); try { setPoints(await appeler(window.destin.diagnostic())) } catch (e) { setErreur(message(e)) } finally { setCours(false) } }
  const pire = points && (points.some(p => p.etat === 'rouge') ? 'rouge' : points.some(p => p.etat === 'orange') ? 'orange' : 'vert')
  return <>
    <p className="aide">Java, mémoire, disque, connexion et fichiers du jeu, en une dizaine de secondes.</p>
    <div className="boutons"><button className="plein" disabled={cours || occupe} onClick={() => void verifier()}>{cours ? 'Vérification…' : 'Vérifier mon PC'}</button></div>
    <p className="aide" role="status">{erreur || (occupe ? 'Attends la fin du jeu ou du téléchargement.' : !pire || cours ? '' : pire === 'vert' ? 'Ton PC est prêt.' : pire === 'orange' ? 'Tu peux jouer. Regarde quand même les points orange.' : 'Règle les points rouges avant de jouer.')}</p>
    {points && <ul className={`voyants ${cours ? 'attend' : ''}`}>{points.map(p => <li key={p.nom} className={`voyant-${p.etat}`}><i role="img" aria-label={NOMS[p.etat]} /><div><strong>{p.nom}</strong><small>{p.conseil}</small></div><span>{p.valeur}</span></li>)}</ul>}
  </>
}