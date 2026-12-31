import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface Config {
  microsoftClientId: string
  /** Vide : navigateur du joueur, retour sur http://localhost. Sinon : fenêtre du launcher, retour sur cette adresse. */
  microsoftRedirection: string
  serveur: { nom: string; hote: string; port: number }
  urls: { site: string; manifestes: string[]; actus: string; etat: string; session: string }
  /** Service qui confirme l'identité d'un compte Minecraft. */
  mojang: string
  versionsParDefaut: { minecraft: string; neoforge: string }
  /** Application Discord dont le nom s'affiche sur le profil. Un identifiant public, pas un secret. */
  discordApplication: string
  miseAJour: { githubProprietaire: string; githubDepot: string }
}

/** Le launcher installé ne lit que son fichier ; les variables DESTIN_* ne servent qu'au développement. */
export function chargerConfig(racine: string, dev: boolean, env: NodeJS.ProcessEnv = process.env): Config {
  const c = JSON.parse(readFileSync(join(racine, 'config', 'launcher.config.json'), 'utf8')) as Config
  c.mojang = 'https://sessionserver.mojang.com'
  if (dev) {
    if (env.DESTIN_SITE) { c.urls.site = env.DESTIN_SITE; c.urls.actus = `${env.DESTIN_SITE}/api/actus`; c.urls.etat = c.urls.session = `${env.DESTIN_SITE}/api/etat` }
    if (env.DESTIN_MOJANG) c.mojang = env.DESTIN_MOJANG
    if (env.DESTIN_CLIENT_ID) { c.microsoftClientId = env.DESTIN_CLIENT_ID; c.microsoftRedirection = env.DESTIN_REDIRECTION ?? '' }
    if (env.DESTIN_MANIFESTE) c.urls.manifestes = [env.DESTIN_MANIFESTE]
    if (env.DESTIN_ACTUS) c.urls.actus = env.DESTIN_ACTUS
    if (env.DESTIN_ETAT) c.urls.etat = env.DESTIN_ETAT
    if (env.DESTIN_SERVEUR) {
      const [hote, port] = env.DESTIN_SERVEUR.split(':')
      c.serveur = { ...c.serveur, hote: hote!, port: Number(port) || 25565 }
    }
  }
  return c
}