import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, normalize } from 'node:path'
import type { Config } from '../config'
import { ErreurHttp, ErreurJoueur, lireJson, urlSure } from './reseau'
import type { Tache, Telechargeur } from './telechargement'

export interface FichierPack { chemin: string; url: string; sha1: string; taille: number }
export interface Manifeste { version: string; minecraft: string; neoforge: string; fichiers: FichierPack[]; packsActifs: string[] }

const DOSSIERS = ['mods', 'config', 'resourcepacks', 'shaderpacks']
const SHA1 = /^[0-9a-f]{40}$/

/** Refuse tout chemin qui sortirait des dossiers du jeu prévus. */
export function cheminSur(brut: unknown): string | null {
  if (typeof brut !== 'string' || /[\0<>:"|?*\\]/.test(brut)) return null
  const p = brut.split('/')
  if (p.length < 2 || !DOSSIERS.includes(p[0]!) || p.some(x => !x || x === '.' || x === '..' || /[. ]$/.test(x))) return null
  return p.join('/')
}

/** Comprend le manifeste DestinEvent et la liste de fichiers du panneau Selvania déjà en ligne. */
export function lireManifeste(brut: unknown, url: string, defaut: Config['versionsParDefaut']): Manifeste {
  const ancien = Array.isArray(brut)
  const o = (ancien ? { fichiers: brut } : brut) as Record<string, unknown>
  if (!o || !Array.isArray(o.fichiers)) throw new ErreurJoueur('La liste des mods du serveur est illisible. Préviens le staff.')
  const fichiers: FichierPack[] = []
  for (const f of o.fichiers as Record<string, unknown>[]) {
    const brutChemin = ancien ? f.path : f.chemin
    const chemin = cheminSur(brutChemin)
    if (!chemin) {
      if (ancien) continue // README.md et autres fichiers hors du jeu
      throw new ErreurJoueur(`Fichier interdit dans la liste des mods : ${String(brutChemin)}`)
    }
    const empreinte = String((ancien ? f.hash : f.sha1) ?? '').toLowerCase(), taille = Number(ancien ? f.size : f.taille)
    if (!SHA1.test(empreinte) || !Number.isSafeInteger(taille) || taille < 0) throw new ErreurJoueur(`Empreinte absente pour ${chemin}. Préviens le staff.`)
    fichiers.push({ chemin, url: urlSure(String(f.url), url), sha1: empreinte, taille })
  }
  if (!fichiers.some(f => f.chemin.startsWith('mods/'))) throw new ErreurJoueur('La liste des mods du serveur est vide. Préviens le staff.')
  const version = (v: unknown, d: string): string => { const s = String(v ?? d); if (!/^[\w.+-]+$/.test(s)) throw new ErreurJoueur('Version invalide dans la liste des mods.'); return s }
  return {
    version: version(o.version, 'panneau'), minecraft: version(o.minecraft, defaut.minecraft), neoforge: version(o.neoforge, defaut.neoforge), fichiers,
    packsActifs: Array.isArray(o.packsActifs) ? o.packsActifs.filter(p => typeof p === 'string' && cheminSur(`resourcepacks/${p}`)) : []
  }
}

/** Prend la première adresse qui répond ; ne passe à la suivante que si le fichier n'existe pas encore (404). */
export async function recupererManifeste(c: Config, signal: AbortSignal): Promise<Manifeste> {
  for (const url of c.urls.manifestes) {
    try { return lireManifeste(await lireJson(url, { signal, cache: 'no-store' }), url, c.versionsParDefaut) }
    catch (e) { if (!(e instanceof ErreurHttp && e.code === 404)) throw e }
  }
  throw new ErreurJoueur('La liste des mods est introuvable sur le site. Préviens le staff.')
}

/** Impose quelques clés d'un fichier « clé = valeur » sans toucher au reste. */
export function imposerCles(texte: string, cles: Record<string, string>): string {
  const lignes = texte.split(/\r?\n/)
  for (const [cle, valeur] of Object.entries(cles)) {
    const i = lignes.findIndex(l => l.split('=')[0]!.trim() === cle && l.includes('='))
    if (i >= 0) lignes[i] = `${cle} = ${valeur}`; else lignes.push(`${cle} = ${valeur}`)
  }
  return lignes.join('\n')
}

/** Active le pack de ressources dans options.txt, en gardant ceux du joueur. */
export function activerPacks(options: string | null, packs: string[]): string {
  // Sans onboardAccessibility:false, le tout premier démarrage attend un clic sur l'écran « Accessibilité » et ne rejoint pas le serveur.
  const base = options ?? 'version:3955\nlang:fr_fr\nonboardAccessibility:false\n'
  const m = /^resourcePacks:(.*)$/m.exec(base)
  let liste: string[] = ['vanilla', 'mod_resources']
  try { if (m) liste = JSON.parse(m[1]!) as string[] } catch { /* ligne abîmée : on repart du défaut */ }
  for (const p of packs) if (!liste.includes(`file/${p}`)) liste.push(`file/${p}`)
  const ligne = `resourcePacks:${JSON.stringify(liste)}`
  return m ? base.replace(/^resourcePacks:.*$/m, () => ligne) : `${base.replace(/\n?$/, '\n')}${ligne}\n`
}

interface EtatPack { fichiers: string[]; packs: string[] }

export async function synchroniser(m: Manifeste, jeu: string, cache: string, t: Telechargeur, noter: (s: string) => void, clesImposees: Record<string, Record<string, string>> = {}): Promise<void> {
  const dans = (c: string): string => join(jeu, normalize(c))
  const fichierEtat = join(cache, 'pack.json')
  let ancien: EtatPack = { fichiers: [], packs: [] }
  try { ancien = JSON.parse(await readFile(fichierEtat, 'utf8')) } catch { /* première installation */ }

  const estConfig = (f: FichierPack): boolean => f.chemin.startsWith('config/')
  const taches: Tache[] = m.fichiers.map(f => ({ url: f.url, sha1: f.sha1, taille: f.taille, strict: true, chemin: estConfig(f) ? join(cache, 'modeles', normalize(f.chemin)) : dans(f.chemin) }))
  await t.assurer('mods et ressources', taches)

  // Le dossier mods appartient au launcher : tout ce qui n'est pas dans la liste s'en va.
  const permis = new Set(m.fichiers.map(f => f.chemin.toLowerCase()))
  await mkdir(dans('mods'), { recursive: true })
  for (const e of await readdir(dans('mods'), { withFileTypes: true, recursive: true })) {
    if (e.isDirectory()) continue
    const complet = join(e.parentPath, e.name), relatif = complet.slice(jeu.length + 1).replaceAll('\\', '/')
    if (!permis.has(relatif.toLowerCase())) { await rm(complet, { force: true }); noter(`Mod retiré : ${relatif}`) }
  }
  // Ailleurs, on ne retire que ce que le launcher avait lui-même installé.
  for (const c of ancien.fichiers) {
    if (cheminSur(c) && !permis.has(c.toLowerCase()) && !c.startsWith('config/')) await rm(dans(c), { force: true })
  }

  // Une config déjà présente garde les choix du joueur, sauf les clés que le serveur impose.
  for (const f of m.fichiers.filter(estConfig)) {
    const cible = dans(f.chemin), modele = join(cache, 'modeles', normalize(f.chemin))
    await mkdir(join(cible, '..'), { recursive: true })
    if (!existsSync(cible)) await writeFile(cible, await readFile(modele))
    const cles = clesImposees[f.chemin]
    if (cles) {
      const avant = await readFile(cible, 'utf8'), apres = imposerCles(avant, cles)
      if (apres !== avant) await writeFile(cible, apres)
    }
  }

  // Un pack n'est activé qu'une fois : si le joueur le retire dans le jeu, son choix tient.
  const options = join(jeu, 'options.txt'), actuelles = await readFile(options, 'utf8').catch(() => null)
  const nouveaux = m.packsActifs.filter(p => actuelles === null || !ancien.packs.includes(p))
  if (nouveaux.length || actuelles === null) await writeFile(options, activerPacks(actuelles, nouveaux))
  await writeFile(fichierEtat, JSON.stringify({ fichiers: m.fichiers.map(f => f.chemin), packs: m.packsActifs } satisfies EtatPack))
  noter(`Pack ${m.version} à jour (${m.fichiers.length} fichiers vérifiés)`)
}