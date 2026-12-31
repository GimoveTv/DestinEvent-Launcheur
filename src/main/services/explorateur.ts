import { open, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, extname, isAbsolute, join, normalize, parse } from 'node:path'
import type { Entree, Lieu, Vue } from '../../commun/types'
import { USAGES, type Usage } from '../../commun/usages'
import { ErreurJoueur } from './reseau'

const MAX = 1500, DELAI = 6000
const JAVA = /^javaw?\.exe$/i

/** L'interface donne un chemin : on n'accepte qu'un chemin entier d'un disque de ce PC, jamais une adresse réseau ni un périphérique. */
export function cheminLocal(c: unknown): string {
  if (typeof c !== 'string' || c.length > 1000 || c.includes('\0')) throw new ErreurJoueur('Chemin invalide.')
  const n = normalize(c)
  if (!isAbsolute(n) || !/^[A-Za-z]:\\/.test(n) || n.slice(2).includes(':')) throw new ErreurJoueur('Choisis un emplacement de ce PC.')
  return n
}
const usageDe = (u: unknown): Usage => { if (typeof u !== 'string' || !Object.hasOwn(USAGES, u)) throw new ErreurJoueur('Demande invalide.'); return u as Usage }
const convient = (usage: Usage, nom: string): boolean => usage === 'java' ? JAVA.test(nom) : (USAGES[usage].extensions as readonly string[]).includes(extname(nom).slice(1).toLowerCase())

/** Un disque réseau éteint peut ne jamais répondre. */
async function borner<T>(p: Promise<T>, ms = DELAI): Promise<T> {
  let h: NodeJS.Timeout | undefined
  try { return await Promise.race([p, new Promise<never>((_, non) => { h = setTimeout(() => non(new ErreurJoueur('Cet emplacement ne répond pas.')), ms) })]) }
  finally { clearTimeout(h) }
}

/** Dernier contrôle avant d'utiliser un choix : le bon genre de fichier, présent, et pas démesuré. */
export async function verifier(usage: Usage, chemin: unknown, max = 25e6): Promise<string> {
  const u = usageDe(usage), c = cheminLocal(chemin), s = await borner(stat(c)).catch(e => { throw e instanceof ErreurJoueur ? e : new ErreurJoueur('Ce fichier est introuvable.') })
  if (u === 'dossier') { if (!s.isDirectory()) throw new ErreurJoueur('Choisis un dossier.'); return c }
  if (!s.isFile() || !convient(u, basename(c))) throw new ErreurJoueur(u === 'java' ? 'Choisis le fichier java.exe ou javaw.exe.' : `Choisis un fichier ${USAGES[u].extensions.join(', ').toUpperCase()}.`)
  if (s.size > max) throw new ErreurJoueur('Ce fichier est trop lourd.')
  return c
}

/** Le dossier du joueur porte son nom Windows : on ne l'affiche pas, il peut être en direct. */
const nommer = (c: string): string => c.toLowerCase() === homedir().toLowerCase() ? 'Mon dossier' : basename(c)

export async function explorer(usage: unknown, chemin: unknown): Promise<Vue> {
  const u = usageDe(usage), ici = cheminLocal(chemin)
  const lus = await borner(readdir(ici, { withFileTypes: true })).catch((e: NodeJS.ErrnoException) => {
    throw e instanceof ErreurJoueur ? e : new ErreurJoueur(e.code === 'EPERM' || e.code === 'EACCES' ? 'Windows ne laisse pas lire ce dossier.' : 'Ce dossier est introuvable.')
  })
  const gardes = lus.filter(e => !/^[.$]|^(System Volume Information|desktop\.ini)$/i.test(e.name) && (e.isDirectory() || e.isSymbolicLink() || e.isFile() && u !== 'dossier' && convient(u, e.name)))
  const entrees = (await borner(Promise.all(gardes.slice(0, MAX).map(async (e): Promise<Entree | null> => {
    const c = join(ici, e.name), s = await stat(c).catch(() => null)
    if (!s || !s.isDirectory() && !(s.isFile() && u !== 'dossier' && convient(u, e.name))) return null
    return { nom: nommer(c), chemin: c, dossier: s.isDirectory(), taille: s.isDirectory() ? 0 : s.size, date: s.mtimeMs }
  })))).filter(e => e !== null)
  return { chemin: ici, fil: fil(ici), entrees, coupe: gardes.length > MAX }
}

/** Le fil d'Ariane, du disque au dossier ouvert. */
export function fil(chemin: string): Lieu[] {
  const { root } = parse(chemin), l: Lieu[] = [{ nom: `Disque ${root.slice(0, 2)}`, chemin: root }]
  let ici = root
  for (const m of chemin.slice(root.length).split('\\').filter(Boolean)) { ici = join(ici, m); l.push({ nom: nommer(ici), chemin: ici }) }
  const moi = l.findIndex(x => x.chemin.toLowerCase() === homedir().toLowerCase())
  return moi > 0 ? l.slice(moi) : l
}

/** Dossiers utiles d'abord, puis les disques. Ce qui n'existe pas n'est pas proposé. */
export async function raccourcis(jeu: string, usuels: Lieu[], usage: unknown): Promise<Lieu[]> {
  const u = usageDe(usage), programmes = process.env.ProgramFiles ?? 'C:\\Program Files'
  const l: Lieu[] = [
    { nom: 'Instance Minecraft', chemin: jeu }, { nom: 'Saves', chemin: join(jeu, 'saves') }, { nom: 'Screenshots', chemin: join(jeu, 'screenshots') }, { nom: 'Logs', chemin: join(jeu, 'logs') }, ...usuels,
    ...(u === 'java' ? ['Java', 'Eclipse Adoptium', 'Microsoft'].map(n => ({ nom: n === 'Java' ? 'Java' : `Java (${n})`, chemin: join(programmes, n) })) : [])
  ]
  const la = async (x: Lieu): Promise<boolean> => borner(stat(x.chemin), 800).then(s => s.isDirectory(), () => false)
  const bons: Lieu[] = []
  for (const x of l) if (await la(x)) bons.push(x)
  // L'un après l'autre, et pas longtemps : un disque réseau absent ne doit pas bloquer les autres lectures.
  const fin = Date.now() + 1500
  for (const d of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (Date.now() > fin) break
    const x = { nom: `Disque ${d}:`, chemin: `${d}:\\` }
    if (await borner(stat(x.chemin), 400).then(() => true, () => false)) bons.push(x)
  }
  return bons
}

/** La fin d'un fichier texte, la partie la plus utile d'un log. */
export async function lireTexte(chemin: string, max = 400_000): Promise<string> {
  const f = await open(chemin, 'r')
  try {
    const { size } = await f.stat(), n = Math.min(size, max), b = Buffer.alloc(n)
    await f.read(b, 0, n, size - n)
    if (b.includes(0)) throw new ErreurJoueur('Ce fichier n\'est pas un texte lisible.')
    const t = b.toString('utf8')
    return size > max ? t.slice(t.indexOf('\n') + 1) : t
  } finally { await f.close() }
}
