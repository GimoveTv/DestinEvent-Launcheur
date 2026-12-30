import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Efface les jetons de session, pour que le joueur puisse coller ses logs sans risque. */
export const masquer = (t: string): string => t
  .replace(/eyJ[\w-]{10,}\.[\w-]+(\.[\w-]+)?/g, '<jeton masqué>')
  .replace(/(--accessToken[ ,=]+)\S+/g, '$1<jeton masqué>')
  .replace(/((?:access_?token|refresh_?token|identityToken)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1<jeton masqué>')
  .replace(/([A-Za-z]:\\Users\\)[^\\\s"]+/g, '$1<joueur>')

export class Journal {
  lignes: string[] = []
  private attente: string[] = []
  private minuteur: NodeJS.Timeout | null = null
  constructor(private fichier: string, private envoyer: (l: string[]) => void) {
    mkdirSync(dirname(fichier), { recursive: true })
    writeFileSync(fichier, '')
  }
  ecrire(texte: string): void {
    const heure = new Date().toTimeString().slice(0, 8)
    const n = masquer(texte).split(/\r?\n/).filter(l => l.trim()).map(l => `[${heure}] ${l}`)
    this.lignes.push(...n)
    if (this.lignes.length > 3000) this.lignes.splice(0, this.lignes.length - 3000)
    this.attente.push(...n)
    // Envois groupés : un jeu bavard ne doit pas ralentir l'interface.
    this.minuteur ??= setTimeout(() => this.vider(), 200)
  }
  vider(): void {
    if (this.minuteur) clearTimeout(this.minuteur)
    this.minuteur = null
    if (!this.attente.length) return
    try { appendFileSync(this.fichier, this.attente.join('\n') + '\n') } catch { /* disque plein : on garde la mémoire */ }
    this.envoyer(this.attente)
    this.attente = []
  }
}