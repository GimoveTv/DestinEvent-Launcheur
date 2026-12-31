import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { TempsJeu } from '../../commun/types'

interface Compteur { total: number; parties: number; longue: number; derniere: number | null; jours: Record<string, number> }
const cle = (t: number): string => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const nombre = (v: unknown): number => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0

/**
 * Temps passé en jeu, par compte, sur ce PC. Le compteur est écrit chaque minute : une coupure ne fait presque rien perdre.
 * Une partie de moins d'une minute n'est pas comptée, ni le temps où le PC était en veille.
 */
export class Temps {
  private comptes: Record<string, Compteur> = {}
  private partie: { uuid: string; repere: number; duree: number; attente: number } | null = null
  constructor(private fichier: string, private maintenant: () => number = Date.now) {
    try {
      const lu = JSON.parse(readFileSync(fichier, 'utf8')) as Record<string, Partial<Compteur>>
      for (const [u, c] of Object.entries(lu)) this.comptes[u] = { total: nombre(c.total), parties: nombre(c.parties), longue: nombre(c.longue), derniere: nombre(c.derniere) || null, jours: Object.fromEntries(Object.entries(c.jours ?? {}).map(([j, s]) => [j, nombre(s)])) }
    } catch { /* jamais joué, ou fichier illisible */ }
  }

  debut(uuid: string): void { this.partie = { uuid, repere: this.maintenant(), duree: 0, attente: 0 } }
  /** À appeler chaque minute pendant la partie. */
  battre(): void {
    const p = this.partie
    if (!p) return
    const t = this.maintenant(), s = (t - p.repere) / 1000
    p.repere = t
    if (s <= 0 || s > 180) return // veille du PC ou horloge changée
    const nouvelle = p.duree < 60
    p.duree += s; p.attente += s
    if (p.duree < 60) return
    const c = this.comptes[p.uuid] ??= { total: 0, parties: 0, longue: 0, derniere: null, jours: {} }
    if (nouvelle) c.parties++
    c.total += p.attente
    c.jours[cle(t)] = (c.jours[cle(t)] ?? 0) + p.attente
    p.attente = 0
    c.longue = Math.max(c.longue, p.duree)
    c.derniere = t
    for (const j of Object.keys(c.jours).sort().slice(0, -30)) delete c.jours[j]
    try { writeFileSync(this.fichier + '.tmp', JSON.stringify(this.comptes)); renameSync(this.fichier + '.tmp', this.fichier) } catch { /* disque plein ou protégé : le compteur reste en mémoire */ }
  }
  fin(): void { this.battre(); this.partie = null }

  lire(uuid: string): TempsJeu {
    const c = this.comptes[uuid], d = new Date(this.maintenant())
    const semaine = Array.from({ length: 7 }, (_, i) => Math.round(c?.jours[cle(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6 + i, 12).getTime())] ?? 0))
    return { total: Math.round(c?.total ?? 0), parties: c?.parties ?? 0, longue: Math.round(c?.longue ?? 0), derniere: c?.derniere ?? null, semaine }
  }
}
