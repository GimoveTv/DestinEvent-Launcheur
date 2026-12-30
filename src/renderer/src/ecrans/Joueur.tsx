import type { Profil } from '../../../commun/types'
import { Tete } from '../composants/Tete'

interface Props { profil: Profil; anime: boolean; occupe: boolean; surDeconnexion(): void }

export function Joueur({ profil, anime, occupe, surDeconnexion }: Props): React.JSX.Element {
  return (
    <main className="page joueur">
      <h1>Espace joueur</h1>
      <div className="carte">
        <Tete profil={profil} anime={anime} />
        <div>
          <h2>{profil.pseudo}</h2>
          <p>{profil.test ? 'Compte de test, sans connexion Microsoft.' : 'Connecté avec Microsoft. Ta session est chiffrée sur ce PC.'}</p>
          <dl><dt>Identifiant Minecraft</dt><dd>{profil.uuid}</dd></dl>
          <button disabled={occupe} onClick={surDeconnexion}>Se déconnecter</button>
          {occupe && <p className="aide">Possible une fois le jeu fermé ou l'installation finie.</p>}
        </div>
      </div>
      <p className="aide">En jeu, tu crées ton propre personnage : les autres te connaîtront sous son nom, pas sous ton pseudo.</p>
    </main>
  )
}
