import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, normalize } from 'node:path'
import type { EtatJeu, Integrite } from '../../commun/types'
import type { Config } from '../config'
import type { Copies } from './copies'
import { ErreurHttp, ErreurJoueur, lireJson, urlSure } from './reseau'
import { enParallele, sha1, type Tache, type Telechargeur } from './telechargement'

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
export async function recupererManifeste(c: Config, signal: AbortSignal, copies?: Copies, noter?: (t: string) => void): Promise<Manifeste> {
  for (const [i, url] of c.urls.manifestes.entries()) {
    const demander = (): Promise<unknown> => lireJson(url, { signal, cache: 'no-store' })
    try {
      const { valeur, date } = copies ? await copies.lire(`manifeste-${i}`, demander) : { valeur: await demander(), date: null }
      if (date) noter?.(`Le site ne répond pas : liste des mods du ${new Date(date).toLocaleString('fr-FR')} reprise`)
      return lireManifeste(valeur, url, c.versionsParDefaut)
    }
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

/** Impose une distance de vue, et rend celle du joueur dès que le réglage est levé. */
export function poserDistance(options: string, distance: number, gardee: number | null): { options: string; gardee: number | null } {
  const lue = Number(/^renderDistance:(\d+)$/m.exec(options)?.[1] ?? 12), veut = distance || gardee
  if (!veut) return { options, gardee: null }
  const ligne = `renderDistance:${veut}`
  return { options: /^renderDistance:.*$/m.test(options) ? options.replace(/^renderDistance:.*$/m, ligne) : `${options.replace(/\n?$/, '\n')}${ligne}\n`, gardee: distance ? gardee ?? lue : null }
}
export async function appliquerDistance(jeu: string, cache: string, distance: number): Promise<void> {
  const f = join(jeu, 'options.txt'), memo = join(cache, 'distance.json')
  const avant = await readFile(f, 'utf8').catch(() => null), gardee = await readFile(memo, 'utf8').then(Number).catch(() => null)
  if (avant === null) return
  const r = poserDistance(avant, distance, gardee || null)
  if (r.options !== avant) await writeFile(f, r.options)
  if (r.gardee) await writeFile(memo, String(r.gardee)); else await rm(memo, { force: true })
}

interface EtatPack { fichiers: string[]; packs: string[]; sha?: Record<string, string> }
const lireEtat = (cache: string): Promise<EtatPack | null> => readFile(join(cache, 'pack.json'), 'utf8').then(t => JSON.parse(t) as EtatPack).catch(() => null)
/** Où se trouve vraiment un fichier du pack : une config est comparée à son modèle, car le joueur peut changer la sienne. */
const reel = (f: FichierPack, jeu: string, cache: string): string => f.chemin.startsWith('config/') ? join(cache, 'modeles', normalize(f.chemin)) : join(jeu, normalize(f.chemin))

async function modsEnTrop(m: Manifeste, jeu: string): Promise<string[]> {
  const permis = new Set(m.fichiers.map(f => f.chemin.toLowerCase())), l: string[] = []
  for (const e of await readdir(join(jeu, 'mods'), { withFileTypes: true, recursive: true }).catch(() => [])) {
    if (e.isDirectory()) continue
    const relatif = join(e.parentPath, e.name).slice(jeu.length + 1).replaceAll('\\', '/')
    if (!permis.has(relatif.toLowerCase())) l.push(relatif)
  }
  return l
}

/** Coup d'œil rapide, sans relire les fichiers : ce qu'il reste à télécharger. */
export async function comparer(m: Manifeste, jeu: string, cache: string): Promise<EtatJeu> {
  const etat = await lireEtat(cache)
  let octets = 0, manque = 0
  for (const f of m.fichiers) {
    const s = await stat(reel(f, jeu, cache)).catch(() => null)
    if (s?.size === f.taille && (!etat?.sha || etat.sha[f.chemin] === f.sha1)) continue
    manque++; octets += f.taille
  }
  const actifs = /^resourcePacks:(.*)$/m.exec(await readFile(join(jeu, 'options.txt'), 'utf8').catch(() => ''))?.[1] ?? ''
  return { version: m.version, installe: !!etat, pret: !!etat && !manque, octets, packActif: !!etat && m.packsActifs.every(p => actifs.includes(JSON.stringify(`file/${p}`))) }
}

/** Relit chaque fichier et compare son empreinte. Ne change rien. */
export async function controler(m: Manifeste, jeu: string, cache: string): Promise<Integrite | null> {
  if (!await lireEtat(cache)) return null
  const abimes: Integrite['abimes'] = []
  await enParallele(m.fichiers, 6, async f => {
    const p = reel(f, jeu, cache), s = await stat(p).catch(() => null)
    if (!s?.isFile()) abimes.push({ chemin: f.chemin, raison: 'absent' })
    else if (s.size !== f.taille || await sha1(p) !== f.sha1) abimes.push({ chemin: f.chemin, raison: 'modifié' })
  })
  // Le jeu lui-même : seuls les fichiers dont la taille ou la date ont bougé sont relus.
  let base = 0
  const trace = await readFile(join(cache, 'verifies.json'), 'utf8').then(t => JSON.parse(t) as Record<string, [number, number, string]>).catch(() => ({}))
  await enParallele(Object.entries(trace).filter(([p]) => !p.startsWith(jeu) && !p.startsWith(cache)), 16, async ([p, [taille, date, h]]) => {
    const s = await stat(p).catch(() => null)
    if (!s || s.size !== taille || (s.mtimeMs !== date && await sha1(p) !== h)) base++
  })
  return { version: m.version, total: m.fichiers.length, abimes, enTrop: await modsEnTrop(m, jeu), base }
}

export async function synchroniser(m: Manifeste, jeu: string, cache: string, t: Telechargeur, noter: (s: string) => void, clesImposees: Record<string, Record<string, string>> = {}): Promise<string[]> {
  const dans = (c: string): string => join(jeu, normalize(c))
  const fichierEtat = join(cache, 'pack.json')
  const ancien: EtatPack = await lireEtat(cache) ?? { fichiers: [], packs: [] }

  const estConfig = (f: FichierPack): boolean => f.chemin.startsWith('config/')
  const taches: Tache[] = m.fichiers.map(f => ({ url: f.url, sha1: f.sha1, taille: f.taille, strict: true, chemin: estConfig(f) ? join(cache, 'modeles', normalize(f.chemin)) : dans(f.chemin) }))
  await t.assurer('mods et ressources', taches)

  // Le dossier mods appartient au launcher. Un ancien mod du pack est effacé ; un fichier ajouté par le joueur est mis de côté.
  const permis = new Set(m.fichiers.map(f => f.chemin.toLowerCase()))
  await mkdir(dans('mods'), { recursive: true })
  const aNous = new Set(ancien.fichiers.map(c => c.toLowerCase())), ecartes: string[] = []
  for (const relatif of await modsEnTrop(m, jeu)) {
    if (aNous.has(relatif.toLowerCase()) || relatif.endsWith('.part')) { await rm(dans(relatif), { force: true }); noter(`Ancien mod effacé : ${relatif}`); continue }
    const nom = relatif.slice(5).replaceAll('/', '_')
    await mkdir(join(jeu, 'mods-ecartes'), { recursive: true })
    await rename(dans(relatif), join(jeu, 'mods-ecartes', nom))
    ecartes.push(nom); noter(`Attention : mod non autorisé mis de côté dans mods-ecartes : ${nom}`)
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
  await writeFile(fichierEtat, JSON.stringify({ fichiers: m.fichiers.map(f => f.chemin), packs: m.packsActifs, sha: Object.fromEntries(m.fichiers.map(f => [f.chemin, f.sha1])) } satisfies EtatPack))
  noter(`Pack ${m.version} à jour (${m.fichiers.length} fichiers vérifiés)`)
  return ecartes
}