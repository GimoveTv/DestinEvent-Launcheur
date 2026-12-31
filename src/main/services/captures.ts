import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Capture } from '../../commun/types'
import { ErreurJoueur } from './reseau'

const NOM = /^[\w][\w .()-]*\.png$/i

/** Le fichier demandé par l'interface, sans jamais sortir du dossier des captures. */
export function cheminCapture(jeu: string, nom: unknown): string {
  if (typeof nom !== 'string' || !NOM.test(nom)) throw new ErreurJoueur('Capture introuvable.')
  return join(jeu, 'screenshots', nom)
}
/** Les captures faites en jeu (F2), la plus récente d'abord. */
export async function listerCaptures(jeu: string, max = 200): Promise<Capture[]> {
  const d = join(jeu, 'screenshots'), l: Capture[] = []
  for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
    if (!e.isFile() || !NOM.test(e.name)) continue
    const s = await stat(join(d, e.name)).catch(() => null)
    if (s) l.push({ nom: e.name, date: s.mtimeMs, taille: s.size })
  }
  return l.sort((a, b) => b.date - a.date).slice(0, max)
}