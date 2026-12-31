import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { createServer as serveurTcp, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { masquer } from '../src/commun/masque'
import { assainir, machine } from '../src/main/reglages'
import { expliquer, lireRetour, uuidTest, versMinecraft } from '../src/main/services/auth'
import { autorise } from '../src/main/services/minecraft'
import { ErreurHttp, urlSure } from '../src/main/services/reseau'
import { lireActus, lireFermeture, ping, texteBrut } from '../src/main/services/statut'
import { activerPacks, cheminSur, imposerCles, lireManifeste, recupererManifeste, synchroniser } from '../src/main/services/synchro'
import { Telechargeur } from '../src/main/services/telechargement'

const sha = (t: string): string => createHash('sha1').update(t).digest('hex')
const defaut = { minecraft: '1.21.1', neoforge: '21.1.248' }
let web: Server, base = '', d = '', appels: Record<string, number> = {}

beforeAll(async () => {
  web = createServer((q, r) => {
    const n = appels[q.url!] = (appels[q.url!] ?? 0) + 1
    if (q.url === '/bon') r.end('contenu')
    else if (q.url === '/instable') { if (n < 2) { r.writeHead(500); r.end() } else r.end('contenu') }
    else if (q.url === '/lent') { r.write('c'); setTimeout(() => r.end('ontenu'), 5000).unref() }
    else if (q.url === '/ancien') r.end(JSON.stringify([{ path: 'README.md', url: `${base}/bon`, hash: sha('contenu'), size: 7 }, { path: 'mods/a.jar', url: `${base}/bon`, hash: sha('contenu'), size: 7 }]))
    else { r.writeHead(404); r.end() }
  })
  await new Promise<void>(ok => web.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${(web.address() as AddressInfo).port}`
})
afterAll(() => { web.closeAllConnections(); web.close() })
beforeEach(() => { d = mkdtempSync(join(tmpdir(), 'destin-')); appels = {}; return () => rmSync(d, { recursive: true, force: true }) })
const nouveau = (signal = new AbortController().signal, tout = false): Telechargeur => new Telechargeur(join(d, 'cache', 'trace.json'), signal, () => {}, () => {}, tout)

describe('manifeste', () => {
  it('refuse les chemins qui sortent du jeu', () => {
    for (const c of ['../x', 'mods/../../x', 'C:/x', '/mods/x', 'mods\\x', 'mods/', 'mods/x.', 'bin/x.exe', 'mods/CON:x', 'options.txt', 5]) expect(cheminSur(c), String(c)).toBeNull()
    expect(cheminSur('mods/[1.21.1] SecurityCraft v1.10.2.1.jar')).toBeTruthy()
    expect(() => lireManifeste({ fichiers: [{ chemin: '../x', url: 'https://a.fr/x', sha1: sha('x'), taille: 1 }] }, 'https://a.fr/', defaut)).toThrow('interdit')
  })
  it('exige une empreinte et HTTPS', () => {
    expect(() => lireManifeste({ fichiers: [{ chemin: 'mods/a.jar', url: 'https://a.fr/x', taille: 1 }] }, 'https://a.fr/', defaut)).toThrow('Empreinte')
    expect(urlSure('http://a.fr/x')).toBe('https://a.fr/x')
    expect(urlSure('http://localhost:1/x')).toBe('http://localhost:1/x')
    expect(() => urlSure('file:///c:/x')).toThrow('refusée')
  })
  it('lit le panneau déjà en ligne quand le nouveau manifeste manque', async () => {
    const c = { urls: { manifestes: [`${base}/absent`, `${base}/ancien`] }, versionsParDefaut: defaut } as never
    const m = await recupererManifeste(c, new AbortController().signal)
    expect(m.fichiers.map(f => f.chemin)).toEqual(['mods/a.jar']); expect(m.neoforge).toBe('21.1.248')
  })
})

describe('téléchargement', () => {
  it('réessaie, vérifie, puis ne retélécharge rien', async () => {
    const t = [{ url: `${base}/instable`, chemin: join(d, 'f'), sha1: sha('contenu'), taille: 7 }]
    expect(await nouveau().assurer('x', t)).toBe(1); expect(appels['/instable']).toBe(2)
    expect(await nouveau().assurer('x', t)).toBe(0)
  }, 20000)
  it('répare un fichier modifié même à taille égale', async () => {
    const t = [{ url: `${base}/bon`, chemin: join(d, 'f'), sha1: sha('contenu'), taille: 7, strict: true }]
    writeFileSync(join(d, 'f'), 'CONTENU')
    expect(await nouveau().assurer('x', t)).toBe(1); expect(readFileSync(join(d, 'f'), 'utf8')).toBe('contenu')
  })
  it('refuse une mauvaise empreinte sans laisser de fichier', async () => {
    await expect(nouveau().assurer('x', [{ url: `${base}/bon`, chemin: join(d, 'f'), sha1: sha('autre'), taille: 7 }])).rejects.toThrow('SHA-1')
    expect(existsSync(join(d, 'f'))).toBe(false); expect(existsSync(join(d, 'f.part'))).toBe(false)
  }, 10000)
  it("s'annule tout de suite", async () => {
    const a = new AbortController(); setTimeout(() => a.abort(), 150); const t0 = Date.now()
    await expect(nouveau(a.signal).assurer('x', [{ url: `${base}/lent`, chemin: join(d, 'f'), sha1: sha('contenu'), taille: 7 }])).rejects.toThrow()
    expect(Date.now() - t0).toBeLessThan(1500); expect(existsSync(join(d, 'f'))).toBe(false)
  })
})

it('synchronise : retire les mods inconnus, garde les choix du joueur', async () => {
  const jeu = join(d, 'jeu'), toml = 'adresse_serveur = "localhost"\neffets_reduits = false\n'
  mkdirSync(join(jeu, 'mods'), { recursive: true }); mkdirSync(join(jeu, 'config')); mkdirSync(join(jeu, 'resourcepacks')); mkdirSync(join(jeu, 'saves'))
  writeFileSync(join(jeu, 'mods', 'triche.jar'), 'x'); writeFileSync(join(jeu, 'resourcepacks', 'perso.zip'), 'x'); writeFileSync(join(jeu, 'saves', 'monde'), 'x')
  writeFileSync(join(jeu, 'config', 'destinevent-client.toml'), toml.replace('false', 'true'))
  const f = (chemin: string): object => ({ chemin, url: `${base}/bon`, sha1: sha('contenu'), taille: 7 })
  const m = lireManifeste({ version: '2', fichiers: [f('mods/a.jar'), f('resourcepacks/H.zip'), f('config/destinevent-client.toml')], packsActifs: ['H.zip'] }, base, defaut)
  const sync = (x = m): Promise<string[]> => synchroniser(x, jeu, join(d, 'cache'), nouveau(), () => {}, { 'config/destinevent-client.toml': { adresse_serveur: '"1.2.3.4:5"' } })
  await sync()
  expect(existsSync(join(jeu, 'mods', 'triche.jar'))).toBe(false); expect(existsSync(join(jeu, 'mods', 'a.jar'))).toBe(true)
  expect(existsSync(join(jeu, 'resourcepacks', 'perso.zip'))).toBe(true); expect(existsSync(join(jeu, 'saves', 'monde'))).toBe(true)
  expect(readFileSync(join(jeu, 'config', 'destinevent-client.toml'), 'utf8')).toBe('adresse_serveur = "1.2.3.4:5"\neffets_reduits = true\n')
  expect(readFileSync(join(jeu, 'options.txt'), 'utf8')).toContain('"file/H.zip"')
  writeFileSync(join(jeu, 'options.txt'), 'resourcePacks:["vanilla"]\n'); await sync()
  expect(readFileSync(join(jeu, 'options.txt'), 'utf8')).toBe('resourcePacks:["vanilla"]\n')
  rmSync(join(jeu, 'options.txt')); await sync()
  expect(readFileSync(join(jeu, 'options.txt'), 'utf8')).toMatch(/onboardAccessibility:false[^]*"file\/H\.zip"/)
  await sync({ ...m, fichiers: m.fichiers.slice(0, 1), packsActifs: [] })
  expect(existsSync(join(jeu, 'resourcepacks', 'H.zip'))).toBe(false); expect(existsSync(join(jeu, 'resourcepacks', 'perso.zip'))).toBe(true)
})

it('modifie les fichiers texte avec soin', () => {
  expect(imposerCles('a = 1\nab = 2', { a: '9', c: '3' })).toBe('a = 9\nab = 2\nc = 3')
  expect(activerPacks('fov:0.5\nresourcePacks:["vanilla","file/x.zip"]\nlang:fr_fr\n', ['H.zip'])).toBe('fov:0.5\nresourcePacks:["vanilla","file/x.zip","file/H.zip"]\nlang:fr_fr\n')
})

describe('connexion', () => {
  const chaine = (xsts: object, etape3: object | number, profil: object | number) => async <T>(url: string): Promise<T> => {
    const r = url.includes('user.auth') ? { Token: 't', DisplayClaims: { xui: [{ uhs: 'u' }] } } : url.includes('xsts') ? xsts : url.includes('login_with') ? etape3 : profil
    if (typeof r === 'number') throw new ErreurHttp(r, url)
    return r as T
  }
  const ok = { Token: 'x', DisplayClaims: { xui: [{ uhs: 'u' }] } }, mc = { access_token: 'a', expires_in: 86400 }
  it('va jusqu’au profil', async () => { expect((await versMinecraft('m', chaine(ok, mc, { id: '1', name: 'Nora' }))).profil.name).toBe('Nora') })
  it('explique chaque refus', async () => {
    await expect(versMinecraft('m', chaine(ok, mc, 404))).rejects.toThrow('ne possède pas Minecraft')
    await expect(versMinecraft('m', chaine({ XErr: 2148916233 }, mc, 404))).rejects.toThrow('profil Xbox')
    await expect(versMinecraft('m', chaine({ XErr: 2148916238 }, mc, 404))).rejects.toThrow('compte enfant')
    await expect(versMinecraft('m', chaine(ok, 403, 404))).rejects.toThrow("pas encore autorisé")
    expect(expliquer(new TypeError('fetch failed'))).toContain('connexion internet')
  })
  it('lit le retour de Microsoft', () => {
    const r = 'https://login.live.com/oauth20_desktop.srf'
    expect(lireRetour(`${r}?code=M.C1&state=s`, 's')).toBe('M.C1')
    expect(() => lireRetour(`${r}?code=M.C1&state=autre`, 's')).toThrow('inattendue')
    try { lireRetour(`${r}?error=access_denied&state=s`, 's'); expect.unreachable() } catch (e) { expect(expliquer(e)).toContain('annulée') }
  })
  it('calcule le même identifiant hors ligne que Minecraft', () => { expect(uuidTest('Notch')).toBe('b50ad385829d3141a2167e7d7539ba7f') })
})

it('masque les jetons et le nom Windows dans les logs', () => {
  const t = masquer('--accessToken eyJabcdefghijkl.mnop.qrst fin C:\\Users\\Jean\\jeu refresh_token: "M.C5_secret"')
  expect(t).not.toMatch(/mnop|Jean|secret/); expect(t).toContain('fin')
})
it('borne les réglages', () => {
  const m = machine(16 * 2 ** 30)
  expect(m).toEqual({ ramTotaleGo: 16, ramMinGo: 2, ramMaxGo: 11, ramConseilleeGo: 5 })
  expect(assainir({ ramGo: 999, largeur: -5, java: 3 as never }, m)).toMatchObject({ ramGo: 11, largeur: 640, java: '', rejoindre: true })
  expect(machine(4 * 2 ** 30).ramMaxGo).toBe(3)
})
it('applique les règles Mojang', () => {
  expect(autorise(undefined)).toBe(true); expect(autorise([{ action: 'allow', os: { name: 'osx' } }])).toBe(false)
  const r = [{ action: 'allow' as const, features: { is_demo_user: true } }]
  expect(autorise(r)).toBe(false); expect(autorise(r, { is_demo_user: true })).toBe(true)
})
it('interroge un serveur Minecraft, même en morceaux', async () => {
  const j = Buffer.from(JSON.stringify({ players: { online: 3, max: 20 }, description: { text: '§8Val-Cendre ', extra: ['§7Boucle 4'] } })), n = j.length
  const vi = (v: number): number[] => v > 127 ? [v & 127 | 128, v >> 7] : [v]
  const corps = Buffer.from([0, ...vi(n), ...j]), tout = Buffer.from([...vi(corps.length), ...corps])
  const s = serveurTcp(c => { c.on('error', () => {}); c.once('data', () => { c.write(tout.subarray(0, 9)); setTimeout(() => c.write(tout.subarray(9)), 30) }) })
  await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok))
  const p = (s.address() as AddressInfo).port
  const r = await ping('127.0.0.1', p); s.close()
  expect(r.players?.online).toBe(3); expect(texteBrut(r.description)).toBe('Val-Cendre Boucle 4')
  await expect(ping('127.0.0.1', 1, 800)).rejects.toThrow()
})
it('lit les actus actuelles sans exécuter de HTML', () => {
  const a = lireActus([{ title: 'v', content: 'a<br>b<script>x', publish_date: '2026-01-01' }, { title: 'n', tag: 'Teaser', link: 'javascript:1', publish_date: '2026-02-01' }, null])
  expect(a.map(x => x.titre)).toEqual(['n', 'v']); expect(a[1]!.contenu).toBe('a\nbx'); expect(a[0]!.lien).toBeNull(); expect(lireActus({})).toEqual([])
})

describe('maintenance totale', () => {
  it('ne ferme le launcher que sur ordre clair du site', () => {
    for (const o of [null, {}, { maintenance: true }, { fermeture: null }, { fermeture: { site: true, launcher: false } }, { fermeture: { launcher: 'oui' } }]) expect(lireFermeture(o)).toBeNull()
    expect(lireFermeture({ fermeture: { launcher: true, titre: 'Pause', texte: 'Un\n\n**Deux** <img src=x>' }, liens: { discord: 'https://discord.gg/x' } })).toEqual({ titre: 'Pause', texte: 'Un\n\n**Deux**', discord: 'https://discord.gg/x' })
    expect(lireFermeture({ fermeture: { launcher: true, texte: 'x'.repeat(9999) }, liens: { discord: 'javascript:alert(1)' } })).toMatchObject({ titre: 'Maintenance', texte: 'x'.repeat(2000), discord: null })
  })
})
