import { statfs } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { freemem, totalmem } from 'node:os'
import type { Integrite, Point, Reglages } from '../../commun/types'
import { versionJava } from './java'
import { urlSure } from './reseau'

const virgule = (n: number, d = 1): string => n.toFixed(d).replace('.', ',')

/** Débit réel depuis le site, en octets par seconde : quatre secondes et quatre mégaoctets au plus. */
export async function mesurerDebit(url: string, ms = 4000, max = 4e6): Promise<number> {
  const fin = new AbortController(), garde = setTimeout(() => fin.abort(), ms + 6000)
  try {
    const r = await fetch(urlSure(url), { cache: 'no-store', signal: fin.signal })
    if (!r.ok || !r.body) throw new Error(`Réponse ${r.status}`)
    const t0 = performance.now()
    let n = 0
    for await (const b of r.body as unknown as AsyncIterable<Uint8Array>) { n += b.length; if (n >= max || performance.now() - t0 >= ms) break }
    return n / Math.max(0.001, (performance.now() - t0) / 1000)
  } finally { clearTimeout(garde); fin.abort() }
}

export const jugerRam = (libre: number, total: number, voulue: number): Point => ({
  nom: 'Mémoire', valeur: `${virgule(libre)} Go libres sur ${Math.round(total)}`,
  etat: libre >= voulue + 1 ? 'vert' : libre >= voulue - 0.5 ? 'orange' : 'rouge',
  conseil: libre >= voulue + 1 ? `De la place pour les ${virgule(voulue)} Go donnés au jeu.` : `Le jeu demande ${virgule(voulue)} Go. Ferme ton navigateur et les logiciels inutiles avant de jouer.`
})
export const jugerDisque = (libre: number): Point => ({
  nom: 'Espace disque', valeur: `${virgule(libre)} Go libres`, etat: libre >= 8 ? 'vert' : libre >= 3 ? 'orange' : 'rouge',
  conseil: libre >= 8 ? 'Largement assez.' : libre >= 3 ? 'Assez pour jouer, mais fais un peu de place.' : 'Le jeu complet prend environ 2 Go. Libère de la place.'
})
export const jugerDebit = (o: number): Point => ({
  nom: 'Débit vers le site', valeur: `${virgule(o / 1e6)} Mo/s`, etat: o >= 1e6 ? 'vert' : o >= 2.5e5 ? 'orange' : 'rouge',
  conseil: o >= 1e6 ? 'Les mises à jour du jeu arriveront vite.' : 'Télécharge le jeu avant la session, et passe en câble si tu peux.'
})
export const jugerIntegrite = (i: Integrite | null): Point => {
  if (!i) return { nom: 'Fichiers du jeu', valeur: 'pas encore installés', etat: 'orange', conseil: 'Ils se téléchargeront au premier lancement. Tu peux le faire en avance depuis l\'accueil.' }
  const n = i.abimes.length + i.base, t = i.enTrop.length
  return {
    nom: 'Fichiers du jeu', valeur: n ? `${n} à réparer` : t ? `${t} en trop` : `${i.total} vérifiés`, etat: n ? 'rouge' : t ? 'orange' : 'vert',
    conseil: n ? 'Clique sur « Réparer l\'instance » dans Fichiers : seuls ces fichiers seront repris.' : t ? 'Des mods qui ne sont pas à nous. Ils seront mis de côté au prochain lancement.' : 'Chaque fichier a la bonne empreinte SHA-1.'
  }
}

interface Options { reglages: Reglages; racine: string; donnees: string; siteFichier(): Promise<string>; integrite(): Promise<Integrite | null>; serveur(): Promise<number> }

/** Tout est testé ici, sur ce PC. Rien n'est envoyé. */
export async function diagnostiquer(o: Options): Promise<Point[]> {
  const fourni = `${o.racine}\\java21\\bin\\java.exe`, exe = o.reglages.java ? o.reglages.java.replace(/javaw\.exe$/i, 'java.exe') : fourni
  const java = async (): Promise<Point> => {
    if (!o.reglages.java && !existsSync(fourni)) return { nom: 'Java 21', valeur: 'pas encore installé', etat: 'orange', conseil: 'Le launcher l\'installera tout seul au premier lancement.' }
    const v = await versionJava(exe)
    return v === 21 ? { nom: 'Java 21', valeur: 'installé', etat: 'vert', conseil: o.reglages.java ? 'Ton propre Java est utilisé.' : 'Fourni par le launcher.' }
      : { nom: 'Java 21', valeur: v ? `version ${v}` : 'ne démarre pas', etat: 'rouge', conseil: o.reglages.java ? 'Reviens au Java fourni dans Fichiers.' : 'Clique sur « Réparer l\'instance » dans Fichiers.' }
  }
  const disque = await statfs(o.donnees).then(s => jugerDisque(Number(s.bavail) * Number(s.bsize) / 2 ** 30))
  const points = [await java(), jugerRam(freemem() / 2 ** 30, totalmem() / 2 ** 30, o.reglages.ramGo), disque]
  // Le réseau d'abord, seul : lire les fichiers en même temps fausserait la mesure.
  points.push(await o.siteFichier().then(u => mesurerDebit(u)).then(jugerDebit).catch(() => ({ nom: 'Débit vers le site', valeur: 'pas de réponse', etat: 'rouge' as const, conseil: 'Vérifie ta connexion, ou réessaie dans quelques minutes.' })))
  points.push(await o.serveur().then((ms): Point => ({ nom: 'Serveur Minecraft', valeur: `${Math.round(ms)} ms`, etat: ms < 120 ? 'vert' : ms < 250 ? 'orange' : 'rouge', conseil: ms < 120 ? 'Réponse rapide.' : 'Réponse lente : arrête les téléchargements et préfère le câble au Wi-Fi.' }))
    .catch((): Point => ({ nom: 'Serveur Minecraft', valeur: 'fermé', etat: 'orange', conseil: 'Normal en dehors des sessions.' })))
  points.push(await o.integrite().then(jugerIntegrite).catch((): Point => ({ nom: 'Fichiers du jeu', valeur: 'liste indisponible', etat: 'orange', conseil: 'Le site ne répond pas. Réessaie plus tard.' })))
  return points
}