import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { masquer } from '../src/commun/masque'
import type { Ticket } from '../src/commun/types'
import { Communaute } from '../src/main/services/amis'
import { Demo } from '../src/main/services/demo'
import { cheminLocal, explorer, fil, lireTexte, raccourcis, verifier } from '../src/main/services/explorateur'
import { Veilleur } from '../src/main/services/veilleur'

const T = (id: number, nonLus: number): Ticket => ({ id, categorie: 'bug', titre: 'Écran noir', statut: 'repondu', cree: 1, maj: 2, nonLus })

describe('tickets', () => {
  const creer = (): { c: Communaute; f: ReturnType<typeof vi.fn> } => {
    const f = vi.fn(async (url: string) => url.includes('mojang') ? new Response(null, { status: 204 }) : new Response(JSON.stringify(url.endsWith('/debut') ? { defi: 'a'.repeat(64) } : url.endsWith('/fin') ? { session: 's1' } : url.endsWith('/tickets') ? { ok: true, id: 7 } : { ok: true })))
    return { f, c: new Communaute({ site: 'https://site.test', mojang: 'https://mojang.test', essai: false, demander: f as unknown as typeof fetch, compte: async () => ({ pseudo: 'Alma', uuid: '1'.repeat(32), jeton: 'JETON-SECRET', test: false }) }) }
  }
  it('envoie un ticket avec ses pièces, et rend son numéro', async () => {
    const { c, f } = creer()
    await expect(c.ouvrirTicket('bug', 'Écran noir', 'Rien ne s\'affiche.', { logs: 'fin', logs_nom: 'launcher.log' }, '0.0.11')).resolves.toBe(7)
    const [url, o] = f.mock.calls.at(-1) as unknown as [string, RequestInit]
    expect(url).toBe('https://site.test/api/tickets'); expect(o.method).toBe('POST')
    expect(JSON.parse(String(o.body))).toMatchObject({ categorie: 'bug', titre: 'Écran noir', logs: 'fin', version: '0.0.11' })
  })
  it('refuse un ticket vide ou un numéro inventé avant tout envoi', async () => {
    const { c, f } = creer()
    await expect((async () => c.ouvrirTicket('bug', 'x', 'y', {}, '1'))()).rejects.toThrow()
    await expect((async () => c.ouvrirTicket('staff', 'Un titre', 'Un texte', {}, '1'))()).rejects.toThrow()
    await expect((async () => c.ticket('../staff' as never))()).rejects.toThrow()
    expect(f).not.toHaveBeenCalled()
  })
  it('prévient seulement des nouvelles réponses', () => {
    const vus: string[] = [], v = new Veilleur({ utile: () => true, discret: () => vus.length > 0, montrer: (t, x, p) => { vus.push(`${p} ${t} ${x}`) } })
    v.tickets([T(1, 1)]); expect(vus).toEqual([])
    v.tickets([T(1, 1), T(2, 0)]); expect(vus).toEqual([])
    v.tickets([T(1, 2), T(2, 0)]); expect(vus[0]).toMatch(/^support .*Écran noir/)
    v.tickets([T(1, 2), T(2, 1)]); expect(vus[1]).not.toContain('Écran noir')
    v.oublier(); v.tickets([T(1, 9)]); expect(vus).toHaveLength(2)
  })
  it('mode test : le staff répond, le ticket se lit, se relance et se ferme', () => {
    const d = new Demo(null, async () => null, 0.005)
    const id = d.ouvrirTicket('bug', 'Un titre', 'Une description', { logs: true, piece: null }, false)
    d.repondreStaff(id, 'Bonjour')
    expect(d.tickets().find(t => t.id === id)).toMatchObject({ statut: 'repondu', nonLus: 1 })
    expect(d.ticket(id).messages.map(m => m.staff)).toEqual([false, true])
    expect(d.tickets().find(t => t.id === id)!.nonLus).toBe(0)
    d.fermerTicket(id); expect(d.ticket(id).statut).toBe('ferme')
    expect(() => d.relancerTicket(id, 'Encore moi', { logs: false, piece: null })).toThrow('fermé')
    d.fermer()
  })
})

describe('secrets retirés des logs', () => {
  it.each(['password=hunter2', 'Mot de passe : hunter2', '"client_secret":"hunter2"', 'api_key=hunter2', '/home/hunter2/jeu', 'C:/Users/hunter2/jeu', 'C:\\Users\\hunter2\\jeu'])('%s', l => expect(masquer(l)).not.toContain('hunter2'))
  it('laisse le reste lisible', () => expect(masquer('ERROR: Cannot load class fr.gimove.Mod at line 12')).toBe('ERROR: Cannot load class fr.gimove.Mod at line 12'))
})

describe.runIf(process.platform === 'win32')('explorateur', () => {
  let d = ''
  beforeAll(() => {
    d = mkdtempSync(join(tmpdir(), 'destin-ex-')); mkdirSync(join(d, 'sous')); mkdirSync(join(d, 'saves'))
    for (const n of ['a.png', 'b.txt', 'c.exe', 'java.exe', '.cache']) writeFileSync(join(d, n), 'ligne 1\nligne 2\n')
  })
  afterAll(() => rmSync(d, { recursive: true, force: true }))
  it('ne montre que ce qui peut être choisi', async () => {
    const noms = async (u: string): Promise<string[]> => (await explorer(u, d)).entrees.map(e => e.nom).sort()
    expect(await noms('skin')).toEqual(['a.png', 'saves', 'sous'])
    expect(await noms('piece')).toEqual(['a.png', 'b.txt', 'saves', 'sous'])
    expect(await noms('java')).toEqual(['java.exe', 'saves', 'sous'])
    expect(await noms('dossier')).toEqual(['saves', 'sous'])
  })
  it('refuse les adresses réseau, les périphériques et les demandes inconnues', async () => {
    for (const c of ['\\\\serveur\\partage', '//serveur/partage', '\\\\.\\C:', 'relatif', 'C:', 'C:\\x:flux', 'C:\\a\0b', 12]) expect(() => cheminLocal(c)).toThrow()
    await expect(explorer('__proto__', d)).rejects.toThrow('invalide'); await expect(explorer('skin', join(d, 'absent'))).rejects.toThrow('introuvable')
  })
  it('revérifie le choix', async () => {
    await expect(verifier('skin', join(d, 'a.png'))).resolves.toBe(join(d, 'a.png')); await expect(verifier('dossier', d)).resolves.toBe(d)
    await expect(verifier('skin', join(d, 'b.txt'))).rejects.toThrow('PNG'); await expect(verifier('java', join(d, 'c.exe'))).rejects.toThrow('java.exe')
    await expect(verifier('skin', join(d, 'a.png'), 3)).rejects.toThrow('lourd'); await expect(verifier('piece', d)).rejects.toThrow()
  })
  it('cache le nom Windows dans le fil, et ne propose que les lieux présents', async () => {
    expect(fil(join(homedir(), 'jeu')).map(x => x.nom)).toEqual(['Mon dossier', 'jeu'])
    const l = await raccourcis(d, [{ nom: 'Documents', chemin: join(d, 'absent') }], 'skin')
    expect(l.slice(0, 2).map(x => x.nom)).toEqual(['Instance Minecraft', 'Saves']); expect(l.some(x => x.nom === 'Documents')).toBe(false)
  })
  it('garde la fin d\'un long texte', async () => expect(await lireTexte(join(d, 'b.txt'), 12)).toBe('ligne 2\n'))
})
