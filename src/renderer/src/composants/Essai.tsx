import type { ActionEssai } from '../../../commun/types'

/** Commandes du mode test, dans la barre de titre : chacune provoque une situation à regarder. */
export function Essai({ travaux, faire }: { travaux: boolean; faire(a: ActionEssai): void }): React.JSX.Element {
  return (
    <div className="essai" role="group" aria-label="Mode test">
      <strong>Mode test</strong>
      <button title="Quelqu'un te demande en ami" onClick={() => faire('demande')}>Demande d'ami</button>
      <button title="Un ami t'écrit" onClick={() => faire('message')}>Message</button>
      <button title="Montre ou cache l'écran de maintenance" aria-pressed={travaux} onClick={() => faire('maintenance')}>Maintenance</button>
      <button title="Montre ce que voit un joueur quand le jeu plante" onClick={() => faire('erreur')}>Plantage</button>
      <button className="sortir" onClick={() => faire('quitter')}>Quitter le test</button>
    </div>
  )
}
