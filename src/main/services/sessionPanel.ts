import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { Coffre } from './auth'

const JETON = /^[0-9a-f]{64}$/

/** Session staff du panel, chiffrée par Windows : ni pseudo ni mot de passe, juste le jeton rendu par le site. */
export class SessionPanel {
  private jeton = ''
  constructor(private readonly fichier: string, private readonly site: string, private readonly coffre: Coffre) {
    try {
      const o = JSON.parse(coffre.dechiffrer(readFileSync(fichier))) as { site?: unknown; jeton?: unknown }
      if (o.site === site && typeof o.jeton === 'string' && JETON.test(o.jeton)) this.jeton = o.jeton
    } catch { /* aucune session gardée, ou celle d'un autre compte Windows */ }
  }
  lire(): string { return this.jeton }
  /** Un texte vide oublie la session. Sans chiffrement disponible, elle ne quitte pas la mémoire. */
  poser(jeton: string): void {
    if (jeton !== '' && !JETON.test(jeton)) return
    this.jeton = jeton
    if (jeton === '') rmSync(this.fichier, { force: true })
    else if (this.coffre.disponible()) writeFileSync(this.fichier, this.coffre.chiffrer(JSON.stringify({ site: this.site, jeton })))
  }
}
