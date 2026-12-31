import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { masquer } from '../commun/masque'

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