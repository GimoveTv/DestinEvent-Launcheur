import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { constants, setPriority } from 'node:os'
import { delimiter, join, normalize } from 'node:path'
import type { Reglages } from '../../commun/types'
import { ErreurJoueur, estPanneReseau, lireJson } from './reseau'
import { sha1, type Tache, type Telechargeur } from './telechargement'

type Regle = { action: 'allow' | 'disallow'; os?: { name?: string; arch?: string }; features?: Record<string, boolean> }
type Argument = string | { rules: Regle[]; value: string | string[] }
interface Bibliotheque { name: string; rules?: Regle[]; downloads?: { artifact?: { path: string; sha1: string; size: number; url: string } } }
interface Version {
  id: string; mainClass: string; type: string; libraries: Bibliotheque[]
  arguments: { game: Argument[]; jvm: Argument[] }
  assetIndex: { id: string; sha1: string; size: number; url: string }
  downloads: { client: { sha1: string; size: number; url: string } }
}
export interface Compte { pseudo: string; uuid: string; jeton: string; test: boolean }
export interface Installation { vanilla: Version; neoforge: Version }

export function autorise(regles: Regle[] | undefined, options: Record<string, boolean> = {}): boolean {
  if (!regles?.length) return true
  let ok = false
  for (const r of regles) {
    const os = !r.os || ((!r.os.name || r.os.name === 'windows') && (!r.os.arch || r.os.arch !== 'x86'))
    const f = !r.features || Object.entries(r.features).every(([k, v]) => (options[k] ?? false) === v)
    if (os && f) ok = r.action === 'allow'
  }
  return ok
}

const utiles = (v: Version): Bibliotheque[] => v.libraries.filter(l => autorise(l.rules) && l.downloads?.artifact && !/natives-windows-(arm64|x86)$/.test(l.name))

/** « groupe:nom:version[:variante] » sans la version : NeoForge passe devant Minecraft en cas de doublon. */
const cle = (nom: string): string => { const [g, a, , c] = nom.split(':'); return `${g}:${a}:${c ?? ''}` }

export class Minecraft {
  constructor(private racine: string, private t: Telechargeur, private noter: (s: string) => void) {}
  private chemin = (...p: string[]): string => join(this.racine, ...p)
  private biblio = (p: string): string => {
    if (p.split(/[\\/]/).includes('..')) throw new Error(`Chemin refusé : ${p}`)
    return this.chemin('libraries', normalize(p))
  }

  private async versionVanilla(id: string): Promise<Version> {
    const f = this.chemin('versions', id, `${id}.json`)
    try {
      const v = await lireJson<{ versions: { id: string; url: string; sha1: string }[] }>('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', { signal: this.t.signal })
      const e = v.versions.find(x => x.id === id)
      if (!e) throw new ErreurJoueur(`Minecraft ${id} est introuvable chez Mojang.`)
      await this.t.assurer(`Minecraft ${id}`, [{ url: e.url, sha1: e.sha1, chemin: f }])
    } catch (e) {
      if (!estPanneReseau(e) || !existsSync(f)) throw e
      this.noter('Mojang injoignable : utilisation de la version déjà installée')
    }
    return JSON.parse(await readFile(f, 'utf8'))
  }

  private taches = (v: Version): Tache[] => utiles(v).map(l => l.downloads!.artifact!).filter(a => a.url).map(a => ({ url: a.url, sha1: a.sha1, taille: a.size, chemin: this.biblio(a.path) }))

  async installer(mc: string, nf: string, java: string): Promise<Installation> {
    const vanilla = await this.versionVanilla(mc)
    const jar = this.chemin('versions', mc, `${mc}.jar`)
    const index = this.chemin('assets', 'indexes', `${vanilla.assetIndex.id}.json`)
    const c = vanilla.downloads.client
    await this.t.assurer('Minecraft', [{ url: c.url, sha1: c.sha1, taille: c.size, chemin: jar }, { url: vanilla.assetIndex.url, sha1: vanilla.assetIndex.sha1, taille: vanilla.assetIndex.size, chemin: index }, ...this.taches(vanilla)])
    const objets = (JSON.parse(await readFile(index, 'utf8')) as { objects: Record<string, { hash: string; size: number }> }).objects
    const uniques = new Map(Object.values(objets).map(o => [o.hash, o.size]))
    await this.t.assurer('sons et textures du jeu', [...uniques].map(([h, taille]) => ({ url: `https://resources.download.minecraft.net/${h.slice(0, 2)}/${h}`, sha1: h, taille, chemin: this.chemin('assets', 'objects', h.slice(0, 2), h) })))
    const neoforge = await this.neoforge(nf, java)
    return { vanilla, neoforge }
  }

  private async neoforge(nf: string, java: string): Promise<Version> {
    const id = `neoforge-${nf}`, f = this.chemin('versions', id, `${id}.json`), sceau = this.chemin('cache', `${id}.json`)
    if (!await this.scelleIntact(sceau, f)) {
      const base = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${nf}/neoforge-${nf}-installer.jar`
      const r = await fetch(`${base}.sha1`, { signal: AbortSignal.any([this.t.signal, AbortSignal.timeout(20000)]) })
      const attendu = (await r.text()).trim()
      if (!r.ok || !/^[0-9a-f]{40}$/.test(attendu)) throw new ErreurJoueur(`NeoForge ${nf} est introuvable sur son site officiel.`)
      const installateur = this.chemin('cache', `neoforge-${nf}-installer.jar`)
      await this.t.assurer('NeoForge', [{ url: base, sha1: attendu, chemin: installateur }])
      // L'installateur officiel refuse un dossier sans ce fichier du launcher Mojang.
      const profils = this.chemin('launcher_profiles.json')
      if (!existsSync(profils)) await writeFile(profils, '{"profiles":{}}')
      this.t.progres('neoforge', 'Préparation de NeoForge', 'Une seule fois, environ une minute')
      await this.executer(java.replace(/javaw\.exe$/i, 'java.exe'), ['-jar', installateur, '--installClient', this.racine])
      const generes = [this.biblio(`net/neoforged/neoforge/${nf}`), this.biblio('net/minecraft/client')]
      const liste: [string, string][] = [[f, await sha1(f)]]
      for (const d of generes) for (const e of await readdir(d, { recursive: true, withFileTypes: true })) if (e.isFile()) { const p = join(e.parentPath, e.name); liste.push([p, await sha1(p)]) }
      await writeFile(sceau, JSON.stringify(liste))
    }
    const v = JSON.parse(await readFile(f, 'utf8')) as Version
    await this.t.assurer('NeoForge', this.taches(v))
    return v
  }

  /** Les fichiers fabriqués par NeoForge n'ont pas d'empreinte publiée : on garde la leur au moment de l'installation. */
  private async scelleIntact(sceau: string, version: string): Promise<boolean> {
    try {
      if (!existsSync(version)) return false
      const liste = JSON.parse(await readFile(sceau, 'utf8')) as [string, string][]
      this.t.progres('verification', 'Vérification : NeoForge')
      return (await Promise.all(liste.map(async ([p, h]) => await sha1(p) === h))).every(Boolean)
    } catch { return false }
  }

  private executer(exe: string, args: string[]): Promise<void> {
    return new Promise((ok, non) => {
      const p = spawn(exe, args, { cwd: this.chemin('cache'), windowsHide: true, signal: this.t.signal })
      let fin = ''
      const lire = (b: Buffer): void => { fin = (fin + b.toString()).slice(-3000) }
      p.stdout.on('data', lire); p.stderr.on('data', lire)
      p.on('error', non)
      p.on('close', code => { if (code === 0) ok(); else { this.noter(fin); non(new ErreurJoueur("L'installation de NeoForge a échoué. Clique sur « Réparer » dans les paramètres.")) } })
    })
  }

  async commande(i: Installation, compte: Compte, r: Reglages, jeu: string, serveur: string | null, version: string): Promise<string[]> {
    const id = i.neoforge.id, natifs = this.chemin('natives'), jar = this.chemin('versions', id, `${id}.jar`)
    await mkdir(natifs, { recursive: true }); await mkdir(jeu, { recursive: true })
    const source = this.chemin('versions', i.vanilla.id, `${i.vanilla.id}.jar`)
    if ((await stat(jar).catch(() => null))?.size !== (await stat(source)).size) await copyFile(source, jar)

    const vus = new Set<string>(), cp: string[] = []
    for (const l of [...utiles(i.neoforge), ...utiles(i.vanilla)]) {
      if (vus.has(cle(l.name))) continue
      vus.add(cle(l.name)); cp.push(this.biblio(l.downloads!.artifact!.path))
    }
    cp.push(jar)
    const options = { has_custom_resolution: !r.pleinEcran, is_quick_play_multiplayer: serveur !== null, has_quick_plays_support: serveur !== null }
    const valeurs: Record<string, string> = {
      auth_player_name: compte.pseudo, version_name: id, game_directory: jeu, assets_root: this.chemin('assets'), assets_index_name: i.vanilla.assetIndex.id,
      auth_uuid: compte.uuid, auth_access_token: compte.jeton, clientid: '', auth_xuid: '', user_type: 'msa', version_type: 'DestinEvent',
      resolution_width: String(r.largeur), resolution_height: String(r.hauteur), quickPlayPath: join(jeu, 'logs', 'quickplay.json'), quickPlayMultiplayer: serveur ?? '',
      natives_directory: natifs, launcher_name: 'DestinEvent', launcher_version: version, classpath: cp.join(delimiter), library_directory: this.chemin('libraries'), classpath_separator: delimiter
    }
    const deplier = (l: Argument[]): string[] => l.flatMap(a => typeof a === 'string' ? [a] : autorise(a.rules, options) ? a.value : [])
      .map(a => a.replace(/\$\{(\w+)\}/g, (tout, k: string) => valeurs[k] ?? tout))
    return [
      `-Xmx${Math.round(r.ramGo * 1024)}M`, '-Xms1024M', '-XX:+UseG1GC', '-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8',
      ...(r.logsDetailles ? ['-Dforge.logging.console.level=debug'] : []),
      ...deplier(i.vanilla.arguments.jvm), ...deplier(i.neoforge.arguments.jvm ?? []), i.neoforge.mainClass,
      ...deplier(i.vanilla.arguments.game), ...deplier(i.neoforge.arguments.game ?? []), ...(r.pleinEcran ? ['--fullscreen'] : [])
    ]
  }
}

export function lancer(java: string, args: string[], jeu: string, lire: (t: string) => void, prioritaire = false): ChildProcess {
  // Détaché : fermer le launcher ne coupe pas la partie en cours.
  const p = spawn(java, args, { cwd: jeu, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  // Un cran au-dessus de la normale : le jeu passe avant le navigateur, sans gêner Windows.
  if (prioritaire && p.pid) try { setPriority(p.pid, constants.priority.PRIORITY_ABOVE_NORMAL) } catch { /* sans importance */ }
  for (const f of [p.stdout, p.stderr]) {
    let reste = ''
    f.setEncoding('utf8').on('data', (b: string) => { const l = (reste + b).split('\n'); reste = l.pop()!; if (l.length) lire(l.join('\n')) }).on('end', () => { if (reste) lire(reste) })
  }
  return p
}

/** Le début du dernier rapport de plantage écrit depuis le lancement, s'il existe. */
export async function rapportPlantage(jeu: string, depuis: number): Promise<string | null> {
  const d = join(jeu, 'crash-reports')
  let dernier: [number, string] | null = null
  for (const n of await readdir(d).catch(() => [])) { const s = await stat(join(d, n)); if (s.mtimeMs >= depuis && (!dernier || s.mtimeMs > dernier[0])) dernier = [s.mtimeMs, join(d, n)] }
  return dernier ? (await readFile(dernier[1], 'utf8')).split('\n').slice(0, 120).join('\n') : null
}
