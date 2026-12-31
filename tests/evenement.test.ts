import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { pourLeDirect, pourLeStaff } from '../src/commun/masque'
import { presetActif, valeursPreset } from '../src/commun/presets'
import type { Amis } from '../src/commun/types'
import { assainir, machine } from '../src/main/reglages'
import { cheminCapture, listerCaptures } from '../src/main/services/captures'
import { Copies } from '../src/main/services/copies'
import { Demo } from '../src/main/services/demo'
import { jugerDebit, jugerDisque, jugerIntegrite, jugerRam } from '../src/main/services/diagnostic'
import { nettoyer, retirerAnciens } from '../src/main/services/nettoyage'
import { PresenceDiscord } from '../src/main/services/presence'
import { ErreurHttp, ErreurJoueur, ErreurPanne } from '../src/main/services/reseau'
import { lireRegie } from '../src/main/services/statut'
import { comparer, controler, poserDistance, synchroniser, type Manifeste } from '../src/main/services/synchro'
import type { Telechargeur } from '../src/main/services/telechargement'
import { Veilleur } from '../src/main/services/veilleur'

let d = ''
beforeEach(() => { d = mkdtempSync(join(tmpdir(), 'destin-')) })
afterEach(() => { rmSync(d, { recursive: true, force: true }) })
const sha = (t: string): string => createHash('sha1').update(t).digest('hex')

it('garde la dernière réponse du site, et refuse une copie abîmée', async () => {
  const c = new Copies(join(d, 'c')), panne = async (): Promise<never> => { throw new ErreurPanne('coupé') }
  await expect(c.lire('actus', panne)).rejects.toThrow('coupé')
  expect(await c.lire('actus', async () => [1])).toEqual({ valeur: [1], date: null })
  const relu = await new Copies(join(d, 'c')).lire('actus', async () => { throw new ErreurHttp(503, 'https://x/a') })
  expect(relu.valeur).toEqual([1]); expect(relu.date).toBeGreaterThan(0)
  // Un refus du site n'est pas une panne : la copie ne doit pas le cacher.
  await expect(c.lire('actus', async () => { throw new ErreurJoueur('refusé') })).rejects.toThrow('refusé')
  await expect(c.lire('actus', async () => { throw new ErreurHttp(404, 'https://x/a') })).rejects.toThrow()
  writeFileSync(join(d, 'c', 'actus.json'), readFileSync(join(d, 'c', 'actus.json'), 'utf8').replace('[1]', '[2]'))
  await expect(c.lire('actus', panne)).rejects.toThrow('coupé')
  await c.lire('perso-a-amis', async () => 1); await c.oublier('perso-')
  await expect(c.lire('perso-a-amis', panne)).rejects.toThrow()
})

it('prévient de ce qui est nouveau, et seulement quand c\'est utile', () => {
  const vus: string[] = []; let utile = true, discret = false
  const v = new Veilleur({ utile: () => utile, discret: () => discret, montrer: (t, x) => { vus.push(`${t} ${x}`) } })
  const ami = (uuid: string, nonLus = 0): Amis['amis'][number] => ({ uuid, pseudo: uuid, presence: 'en-ligne', vu: null, nonLus }) as Amis['amis'][number]
  const l = (recues: string[], nonLus: number): Amis => ({ amis: [ami('Lou', nonLus)], recues: recues.map(u => ami(u)), envoyees: [], bloques: [], recents: [] })
  v.amis(l(['Sam'], 3)); expect(vus).toEqual([])
  v.amis(l(['Sam', 'Max'], 4)); expect(vus).toEqual(["Demande d'ami Max veut devenir ton ami.", "Nouveau message Lou t'a écrit."])
  v.amis(l(['Sam', 'Max'], 4)); expect(vus).toHaveLength(2)
  discret = true; v.amis(l(['Sam', 'Max'], 5)); expect(vus[2]).not.toContain('Lou')
  utile = false; v.amis(l([], 6)); expect(vus).toHaveLength(3)
  utile = true
  const s = (etat: 'en-ligne' | 'hors-ligne'): Parameters<Veilleur['statut']>[0] => ({ etat }) as Parameters<Veilleur['statut']>[0]
  v.statut(s('en-ligne')); v.statut(s('hors-ligne')); v.statut(s('en-ligne')); expect(vus).toHaveLength(4)
  const r = (id: string | null): Parameters<Veilleur['regie']>[0] => ({ fermeture: null, decompte: null, diffusion: id ? { id, texte: 'Dans 10 min', alerte: false } : null })
  v.regie(r('1')); expect(vus).toHaveLength(4); v.regie(r('2')); v.regie(r('2')); v.regie(r(null)); expect(vus).toHaveLength(5)
})

it('corrige l\'heure du compte à rebours et nettoie les textes', () => {
  const r = lireRegie({ heure: 1000, diffusion: { id: 7, texte: '<b>Ouverture</b>', ton: 'alerte' }, decompte: { titre: '', texte: 'x', fin: 1060 } }, 5_000_000)
  expect(r.decompte).toEqual({ titre: 'Ouverture des portes', texte: 'x', fin: 5_060_000 })
  expect(r.diffusion).toMatchObject({ id: '7', texte: 'Ouverture', alerte: true })
  expect(lireRegie(null)).toEqual({ fermeture: null, diffusion: null, decompte: null })
  expect(lireRegie({ decompte: { fin: 'demain' }, diffusion: 'x' })).toMatchObject({ diffusion: null, decompte: null })
})

it('retire tout ce qui est privé avant d\'envoyer des logs', () => {
  const t = pourLeStaff(['--accessToken eyJabcdefghijkl.mnop.qrst', 'connexion à 88.12.4.9:25565, local 127.0.0.1', 'compte jean.dupont@mail.example.fr', '[Render thread/INFO]: [CHAT] <Lou> secret', 'C:\\Users\\Jean\\jeu', 'fin'])
  expect(t).not.toMatch(/mnop|88\.12|jean|secret/i); expect(t).toContain('127.0.0.1'); expect(t).toContain('fin')
  const long = pourLeStaff(Array.from({ length: 30000 }, (_, i) => `ligne ${i}`), 1000)
  expect(long.length).toBeLessThanOrEqual(1000); expect(long).toMatch(/^ligne \d+\n/); expect(long).toContain('ligne 29999')
  expect(pourLeDirect('ouvre C:\\Users\\Jean\\AppData\\x.jar et D:/Jeux/a')).toBe('ouvre <chemin masqué> et <chemin masqué>')
})

it('reconnaît un preset à ce qu\'il règle', () => {
  const m = machine(), base = assainir({}, m)
  for (const p of ['live', 'test', 'faible'] as const) expect(presetActif(assainir({ ...base, ...valeursPreset(p, m) }, m), m)).toBe(p)
  expect(presetActif({ ...base, ...valeursPreset('live', m), rejoindre: false }, m)).toBeNull()
  expect(assainir({ distance: 900, streamer: 'oui' } as unknown as Parameters<typeof assainir>[0], m)).toMatchObject({ distance: 32, streamer: false, notifications: true, discord: true, rappel: true })
})

it('impose la distance de vue puis rend celle du joueur', () => {
  const a = poserDistance('lang:fr_fr\nrenderDistance:16\n', 6, null)
  expect(a).toEqual({ options: 'lang:fr_fr\nrenderDistance:6\n', gardee: 16 })
  expect(poserDistance(a.options, 6, a.gardee)).toEqual(a)
  expect(poserDistance(a.options, 0, a.gardee)).toEqual({ options: 'lang:fr_fr\nrenderDistance:16\n', gardee: null })
  expect(poserDistance('renderDistance:9\n', 0, null)).toEqual({ options: 'renderDistance:9\n', gardee: null })
})

it('trouve les mods abîmés, et met de côté ceux du joueur sans les effacer', async () => {
  const jeu = join(d, 'jeu'), cache = join(d, 'cache')
  const m = { version: '3', minecraft: '1', neoforge: '2', packsActifs: [], fichiers: ['a', 'b'].map(n => ({ chemin: `mods/${n}.jar`, url: `https://x/${n}`, sha1: sha(n), taille: 1 })) } as unknown as Manifeste
  let pris: string[] = []
  const t = { assurer: async (_: string, l: { chemin: string; sha1: string }[]) => { for (const x of l) { const n = x.chemin.at(-5)!; if (existsSync(x.chemin) && sha(readFileSync(x.chemin, 'utf8')) === x.sha1) continue; mkdirSync(join(x.chemin, '..'), { recursive: true }); writeFileSync(x.chemin, n); pris.push(n) } } } as unknown as Telechargeur
  expect(await controler(m, jeu, cache)).toBeNull()
  mkdirSync(cache, { recursive: true })
  await synchroniser(m, jeu, cache, t, () => {})
  expect(await controler(m, jeu, cache)).toMatchObject({ total: 2, abimes: [], enTrop: [], base: 0 })
  expect(await comparer(m, jeu, cache)).toMatchObject({ installe: true, pret: true, octets: 0 })
  writeFileSync(join(jeu, 'mods', 'a.jar'), 'X'); writeFileSync(join(jeu, 'mods', 'triche.jar'), 'T')
  const i = await controler(m, jeu, cache)
  expect(i).toMatchObject({ abimes: [{ chemin: 'mods/a.jar', raison: 'modifié' }], enTrop: ['mods/triche.jar'] })
  expect(jugerIntegrite(i).etat).toBe('rouge')
  pris = []
  expect(await synchroniser(m, jeu, cache, t, () => {})).toEqual(['triche.jar'])
  expect(pris).toEqual(['a'])
  expect(readFileSync(join(jeu, 'mods-ecartes', 'triche.jar'), 'utf8')).toBe('T')
  expect(await comparer({ ...m, fichiers: [{ ...m.fichiers[0]!, sha1: sha('z') }, m.fichiers[1]!] }, jeu, cache)).toMatchObject({ pret: false, octets: 1 })
})

it('n\'efface que les vieux logs et les restes, jamais les captures', async () => {
  const jeu = join(d, 'jeu'), cache = join(d, 'cache'), vieux = new Date(Date.now() - 60 * 86400_000)
  for (const x of ['logs', 'screenshots', 'saves']) mkdirSync(join(jeu, x), { recursive: true })
  mkdirSync(cache)
  const poser = (f: string): string => { writeFileSync(f, 'xx'); utimesSync(f, vieux, vieux); return f }
  const logs = Array.from({ length: 8 }, (_, i) => poser(join(jeu, 'logs', `${i}.log.gz`))), garde = [poser(join(jeu, 'screenshots', 'a.png')), poser(join(jeu, 'saves', 'monde.log')), poser(join(cache, 'pack.json'))], reste = poser(join(cache, 'x.jar.part'))
  expect(await nettoyer(jeu, cache)).toBe(8)
  expect(logs.filter(existsSync)).toHaveLength(5); expect(garde.every(existsSync)).toBe(true); expect(existsSync(reste)).toBe(false)
  for (const v of ['neoforge-21.1.100', 'neoforge-21.1.248', '1.21.1']) mkdirSync(join(d, 'versions', v), { recursive: true })
  expect(await retirerAnciens(d, '21.1.248')).toEqual(['neoforge-21.1.100'])
  expect(existsSync(join(d, 'versions', '1.21.1'))).toBe(true)
})

it('liste les captures sans jamais sortir de leur dossier', async () => {
  mkdirSync(join(d, 'screenshots')); writeFileSync(join(d, 'screenshots', '2027-01-02_10.00.00.png'), 'x'); writeFileSync(join(d, 'screenshots', 'note.txt'), 'x')
  expect((await listerCaptures(d)).map(c => c.nom)).toEqual(['2027-01-02_10.00.00.png'])
  for (const n of ['../a.png', '..\\a.png', 'C:\\a.png', '', null, 'a.exe', '.png']) expect(() => cheminCapture(d, n)).toThrow(ErreurJoueur)
})

it('classe la mémoire, le disque et le débit', () => {
  expect([jugerRam(8, 16, 4), jugerRam(4, 16, 4), jugerRam(2, 16, 4)].map(p => p.etat)).toEqual(['vert', 'orange', 'rouge'])
  expect([jugerDisque(50), jugerDisque(4), jugerDisque(1)].map(p => p.etat)).toEqual(['vert', 'orange', 'rouge'])
  expect([jugerDebit(5e6), jugerDebit(5e5), jugerDebit(1e4)].map(p => p.etat)).toEqual(['vert', 'orange', 'rouge'])
})

it('parle à Discord par son tuyau, et se tait s\'il est fermé', async () => {
  const tuyau = `\\\\.\\pipe\\destin-essai-${process.pid}`, recus: { op: number; o: { client_id?: string; args?: { activity: Record<string, unknown> } } }[] = []
  const trame = (op: number, o: unknown): Buffer => { const b = Buffer.from(JSON.stringify(o)), t = Buffer.alloc(8); t.writeUInt32LE(op, 0); t.writeUInt32LE(b.length, 4); return Buffer.concat([t, b]) }
  const prises: Socket[] = []
  const serveur: Server = createServer(s => { prises.push(s); s.on('data', (b: Buffer) => { for (let i = 0; i < b.length;) { const n = b.readUInt32LE(i + 4), op = b.readUInt32LE(i); recus.push({ op, o: JSON.parse(b.subarray(i + 8, i + 8 + n).toString()) }); if (op === 0) s.write(trame(1, { evt: 'READY' })); i += 8 + n } }) })
  await new Promise<void>(ok => serveur.listen(tuyau, ok))
  const p = new PresenceDiscord('123', [`${tuyau}-absent`, tuyau], 50)
  const attendre = async (n: number): Promise<void> => { for (let i = 0; i < 100 && recus.length < n; i++) await new Promise(ok => setTimeout(ok, 20)) }
  p.montrer({ details: 'Dans le launcher' }); await attendre(2)
  p.montrer({ details: 'Dans le launcher' }); p.montrer({ details: 'Sur DestinEvent — Boucle 2' }); await attendre(3)
  expect(recus.map(r => r.o.client_id ?? r.o.args!.activity.details)).toEqual(['123', 'Dans le launcher', 'Sur DestinEvent — Boucle 2'])
  prises[0]!.destroy(); await attendre(5); expect(recus).toHaveLength(5) // Discord relancé : on revient tout seul.
  p.couper(); serveur.close()
  const seul = new PresenceDiscord('123', [`${tuyau}-absent`], 20); seul.montrer({ details: 'x' }); await new Promise(ok => setTimeout(ok, 60)); seul.montrer(null)
})

it('joue chaque situation du mode test sans toucher au site', () => {
  const x = new Demo(null, async () => null)
  x.vie('derniere-vie'); expect(x.personnage).toMatchObject({ vies: 1, elimine: false })
  x.vie('elimine'); expect(x.personnage).toMatchObject({ vies: 0, elimine: true }); expect(x.dossier().boucles.at(-1)!.issue).toBe('finale')
  x.vie('elimine'); expect(x.personnage).toMatchObject({ vies: 2, elimine: false })
  x.rebours(); expect(x.regie().decompte!.fin).toBeGreaterThan(Date.now() + 60000); x.rebours(); expect(x.regie().decompte).toBeNull()
  x.signal('radio'); x.signal('radio'); expect(new Set(x.signaux().map(s => s.id)).size).toBe(2)
  x.annoncer(); expect(x.regie().diffusion).not.toBeNull()
  x.panne = true; expect(() => x.regie()).toThrow(ErreurPanne)
})