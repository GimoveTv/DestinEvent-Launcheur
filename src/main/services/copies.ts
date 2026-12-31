import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { estPanneSite } from './reseau'

const empreinte = (t: string): string => createHash('sha1').update(t).digest('hex')

/** Dernières réponses du site, relues quand il ne répond plus. Une copie abîmée est ignorée. */
export class Copies {
  private derniers = new Map<string, string>()
  constructor(private dossier: string) {}
  private fichier = (nom: string): string => join(this.dossier, `${nom.replace(/[^\w-]/g, '')}.json`)

  /** « date » : null pour une réponse fraîche, sinon le moment où la copie a été prise. */
  async lire<T>(nom: string, demander: () => Promise<T>): Promise<{ valeur: T; date: number | null }> {
    try {
      const valeur = await demander(), texte = JSON.stringify(valeur)
      if (this.derniers.get(nom) !== texte) {
        this.derniers.set(nom, texte)
        await mkdir(this.dossier, { recursive: true }).then(() => writeFile(this.fichier(nom), JSON.stringify({ sha1: empreinte(texte), date: Date.now(), texte }))).catch(() => { /* disque plein : on s'en passe */ })
      }
      return { valeur, date: null }
    } catch (e) {
      if (!estPanneSite(e)) throw e
      const c = await readFile(this.fichier(nom), 'utf8').then(t => JSON.parse(t) as { sha1: string; date: number; texte: string }).catch(() => null)
      if (!c || typeof c.texte !== 'string' || empreinte(c.texte) !== c.sha1) throw e
      return { valeur: JSON.parse(c.texte) as T, date: c.date }
    }
  }
  /** À la déconnexion : rien de personnel ne reste. */
  async oublier(debut: string): Promise<void> {
    for (const k of this.derniers.keys()) if (k.startsWith(debut)) this.derniers.delete(k)
    for (const n of await readdir(this.dossier).catch(() => [])) if (n.startsWith(debut)) await rm(join(this.dossier, n), { force: true }).catch(() => {})
  }
}