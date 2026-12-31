import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Temps } from '../src/main/services/temps'

let d = '', f = '', t = 0
beforeEach(() => { d = mkdtempSync(join(tmpdir(), 'destin-temps-')); f = join(d, 'temps.json'); t = new Date(2027, 0, 10, 15, 0).getTime() })
afterEach(() => rmSync(d, { recursive: true, force: true }))
const jouer = (x: Temps, minutes: number, u = 'a'): void => { x.debut(u); for (let i = 0; i < minutes; i++) { t += 60000; x.battre() } x.fin() }

describe('temps de jeu', () => {
  it('additionne les parties, compte par compte, et survit au redémarrage', () => {
    const x = new Temps(f, () => t)
    jouer(x, 10); jouer(x, 25); jouer(x, 5, 'b')
    const y = new Temps(f, () => t)
    expect(y.lire('a')).toEqual({ total: 2100, parties: 2, longue: 1500, derniere: t - 300000, semaine: [0, 0, 0, 0, 0, 0, 2100] })
    expect(y.lire('b').total).toBe(300)
    expect(y.lire('c')).toEqual({ total: 0, parties: 0, longue: 0, derniere: null, semaine: [0, 0, 0, 0, 0, 0, 0] })
  })
  it('garde le temps déjà écrit si le launcher est coupé', () => {
    const x = new Temps(f, () => t)
    x.debut('a'); for (let i = 0; i < 3; i++) { t += 60000; x.battre() }
    expect(new Temps(f, () => t).lire('a')).toMatchObject({ total: 180, parties: 1 })
  })
  it('ignore un démarrage raté et la veille du PC', () => {
    const x = new Temps(f, () => t)
    x.debut('a'); t += 20000; x.fin()
    expect(x.lire('a')).toMatchObject({ total: 0, parties: 0 })
    x.debut('a'); t += 60000; x.battre(); t += 8 * 3600000; x.battre(); t += 30000; x.fin()
    expect(x.lire('a')).toMatchObject({ total: 90, parties: 1 })
  })
  it('range les jours, et repart de zéro sur un fichier abîmé', () => {
    const x = new Temps(f, () => t)
    jouer(x, 2); t += 2 * 86400000; jouer(x, 1)
    expect(x.lire('a').semaine).toEqual([0, 0, 0, 0, 120, 0, 60])
    expect(readFileSync(f, 'utf8')).toContain('2027-01-12')
    writeFileSync(f, '{abîmé')
    expect(new Temps(f, () => t).lire('a').total).toBe(0)
  })
})
