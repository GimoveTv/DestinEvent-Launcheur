import { afterEach, describe, expect, it } from 'vitest'
import type { Profil, Progression } from '../src/commun/types'
import { Demo, peindre } from '../src/main/services/demo'
import { lireImage } from '../src/main/services/skins'

const dodo = (ms: number): Promise<void> => new Promise(o => setTimeout(o, ms))
let d: Demo
const ouvrir = (vrai: Profil | null = null, skin = async (): Promise<null> => null): Demo => d = new Demo(vrai, skin, 0.005)
afterEach(() => d?.fermer())

describe('mode test', () => {
  it('les amis acceptent, écrivent et répondent ; une personne hors ligne se tait', async () => {
    ouvrir()
    expect(d.ajouter('Quelquun')).toBe('demande')
    expect(() => d.ajouter('quelquun')).toThrow('déjà envoyée')
    expect(d.amis().envoyees).toHaveLength(1)
    await dodo(80)
    const q = d.amis().amis.find(a => a.pseudo === 'Quelquun')!
    expect(q).toMatchObject({ presence: 'en-ligne', nonLus: 1 })
    d.ecrire(q.uuid, 'Salut')
    expect(d.messages(q.uuid).at(-1)).toMatchObject({ moi: true, lu: false })
    await dodo(60)
    expect(d.messages(q.uuid).map(m => m.moi)).toEqual([false, true, false])
    expect(d.amis().amis.find(a => a.uuid === q.uuid)!.nonLus).toBe(0)
    const absent = d.amis().amis.find(a => a.presence === 'hors-ligne')!
    d.ecrire(absent.uuid, 'Tu es là ?'); await dodo(60)
    expect(d.messages(absent.uuid)).toHaveLength(1)
  })
  it('demandes reçues, refus, blocage et annulation', async () => {
    ouvrir()
    for (let i = 0; i < 6; i++) d.demande()
    const r = d.amis().recues
    expect(new Set(r.map(a => a.pseudo)).size).toBe(7)
    expect(r.every(a => /^\w{3,16}$/.test(a.pseudo))).toBe(true)
    d.agir(r[0]!.uuid, 'accepter'); d.agir(r[1]!.uuid, 'retirer'); d.agir(r[2]!.uuid, 'bloquer')
    expect([d.amis().amis.length, d.amis().recues.length, d.amis().bloques.length]).toEqual([4, 4, 1])
    d.ajouter('Annulee'); d.agir(d.amis().envoyees[0]!.uuid, 'retirer'); await dodo(60)
    expect(d.amis().amis).toHaveLength(4)
  })
  it('faux lancement complet, et annulable', async () => {
    ouvrir()
    const vues: Progression[] = []
    await d.jouer(new AbortController().signal, p => vues.push(p))
    expect([...new Set(vues.map(p => p.etape))]).toEqual(['verification', 'telechargement', 'lancement', 'en-jeu'])
    expect(d.temps).toMatchObject({ total: 45900, parties: 15 })
    const c = new AbortController(), p = d.jouer(c.signal, () => {}); c.abort()
    await expect(p).rejects.toThrow()
    expect(d.temps.parties).toBe(15)
  })
  it('skins valides, et celui du vrai compte s\'il est connecté', async () => {
    const s = peindre(['e0ac88', '3b2430', 'ff1fa0', '2b2f45'])
    expect(lireImage(Buffer.from(s.image.split(',')[1]!, 'base64'), false)).toEqual(s)
    ouvrir()
    expect((await d.skin(d.profil.uuid))?.image).toBe(d.profil.skin)
    let demande = ''
    const e = new Demo({ pseudo: 'Vrai', uuid: 'abc', skin: 'data:x', test: false }, async u => { demande = u; return s })
    expect(await e.skin(e.profil.uuid)).toBe(s)
    expect([demande, e.profil.skin, e.profil.pseudo]).toEqual(['abc', 'data:x', 'TestDestin'])
    e.fermer()
  })
})
