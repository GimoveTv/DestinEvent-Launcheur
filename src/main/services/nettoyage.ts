import { readdir, rm, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const JOUR = 86400_000

/** Garde les « garder » plus récents, puis efface ce qui dépasse « jours ». */
async function alleger(dossier: string, choisir: RegExp, garder: number, jours: number, maintenant: number): Promise<number> {
  const l: { f: string; date: number; taille: number }[] = []
  for (const e of await readdir(dossier, { withFileTypes: true }).catch(() => [])) {
    if (!e.isFile() || !choisir.test(e.name)) continue
    const f = join(dossier, e.name), s = await stat(f).catch(() => null)
    if (s) l.push({ f, date: s.mtimeMs, taille: s.size })
  }
  let octets = 0
  for (const x of l.sort((a, b) => b.date - a.date).slice(garder)) {
    if (maintenant - x.date < jours * JOUR) continue
    if (await unlink(x.f).then(() => true, () => false)) octets += x.taille
  }
  return octets
}

/** Au démarrage : seulement ce qui se refait tout seul. Mondes, captures et réglages ne sont jamais touchés. */
export async function nettoyer(jeu: string, cache: string, maintenant = Date.now()): Promise<number> {
  return await alleger(join(jeu, 'logs'), /\.(log|log\.gz)$/i, 5, 14, maintenant)
    + await alleger(join(jeu, 'crash-reports'), /\.txt$/i, 5, 30, maintenant)
    + await alleger(cache, /\.part$/i, 0, 1, maintenant)
    + await alleger(cache, /installer\.jar(\.log)?$/i, 0, 7, maintenant)
}

/** Après une installation réussie : les NeoForge des anciennes versions du pack. */
export async function retirerAnciens(racine: string, neoforge: string): Promise<string[]> {
  const retires: string[] = []
  for (const [d, garde] of [[join(racine, 'versions'), `neoforge-${neoforge}`], [join(racine, 'libraries', 'net', 'neoforged', 'neoforge'), neoforge]] as const)
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || e.name === garde || !/^(neoforge-)?\d+\.\d+\.\d+/.test(e.name) || (garde.startsWith('neoforge-') && !e.name.startsWith('neoforge-'))) continue
      await rm(join(d, e.name), { recursive: true, force: true }).then(() => retires.push(e.name), () => {})
    }
  return retires
}