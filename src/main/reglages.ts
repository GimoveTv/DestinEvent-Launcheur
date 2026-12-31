import { readFileSync, writeFileSync } from 'node:fs'
import { totalmem } from 'node:os'
import type { Machine, Reglages } from '../commun/types'

const borne = (v: unknown, min: number, max: number, defaut: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defaut

export function machine(octets = totalmem()): Machine {
  const total = Math.round(octets / 2 ** 30)
  // Windows et le vocal gardent toujours de quoi respirer.
  const max = Math.max(3, Math.min(16, Math.floor(total * 0.7)))
  return { ramTotaleGo: total, ramMinGo: 2, ramMaxGo: max, ramConseilleeGo: Math.min(max, total >= 24 ? 6 : total >= 16 ? 5 : total >= 12 ? 4 : 3) }
}

/** Remet toute valeur reçue dans ses limites : l'interface n'est jamais crue sur parole. */
export function assainir(x: Partial<Reglages> | null | undefined, m: Machine): Reglages {
  const r = x ?? {}
  return {
    ramGo: Math.round(borne(r.ramGo, m.ramMinGo, m.ramMaxGo, m.ramConseilleeGo) * 2) / 2,
    largeur: Math.round(borne(r.largeur, 640, 7680, 1280)),
    hauteur: Math.round(borne(r.hauteur, 480, 4320, 720)),
    pleinEcran: r.pleinEcran === true,
    java: typeof r.java === 'string' ? r.java : '',
    apresLancement: r.apresLancement === 'garder' ? 'garder' : 'masquer',
    rejoindre: r.rejoindre !== false,
    sons: r.sons !== false,
    volume: Math.round(borne(r.volume, 0, 100, 60)),
    animations: r.animations !== false,
    accesStaff: r.accesStaff === true,
    streamer: r.streamer === true,
    notifications: r.notifications !== false,
    discord: r.discord !== false,
    rappel: r.rappel !== false,
    avance: r.avance !== false,
    distance: r.distance === 0 ? 0 : Math.round(borne(r.distance, 2, 32, 0)),
    logsDetailles: r.logsDetailles === true
  }
}

export class ReglagesFichier {
  readonly machine = machine()
  valeur: Reglages
  constructor(private fichier: string) {
    let lu: Partial<Reglages> | null = null
    try { lu = JSON.parse(readFileSync(fichier, 'utf8')) } catch { /* premier démarrage */ }
    this.valeur = assainir(lu, this.machine)
  }
  enregistrer(r: Partial<Reglages>): Reglages {
    this.valeur = assainir(r, this.machine)
    writeFileSync(this.fichier, JSON.stringify(this.valeur, null, 2))
    return this.valeur
  }
}