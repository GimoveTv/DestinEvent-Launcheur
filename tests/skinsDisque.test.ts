import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import type { Config } from '../src/main/config'
import type { Actu } from '../src/commun/types'
import { Skins } from '../src/main/services/skins'
import { lireStatut, memoireVide } from '../src/main/services/statut'
import { Veilleur } from '../src/main/services/veilleur'

const HTTP = 'http://', T = `${HTTP}textures.minecraft.net/texture/abc`, id = '1'.repeat(31) + '7'
const profil = (url: string): object => ({ properties: [{ name: 'textures', value: Buffer.from(JSON.stringify({ textures: { SKIN: { url } } })).toString('base64') }] })
const png = (marque = 0): Buffer => { const b = Buffer.alloc(60); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(64, 16); b.writeUInt32BE(64, 20); b[40] = marque; return b }

it('garde les skins sur le disque, les montre tout de suite et les vérifie derrière', async () => {
  const d = await mkdtemp(join(tmpdir(), 'skins-')), changes: string[] = [], vus: string[] = []
  let t = 1e12, texture = T, panne = false
  const f = (async (u: string) => {
    vus.push(u)
    if (panne) throw new Error('panne')
    return u.includes('/profile/') ? Response.json(profil(texture)) : new Response(new Uint8Array(png(texture === T ? 0 : 9)))
  }) as unknown as typeof fetch
  const neuf = (): Skins => new Skins('https://mojang.test', f, () => t, d, u => { changes.push(u) })
  const calme = (): Promise<void> => new Promise(r => setTimeout(r, 60))
  try {
    const a = await neuf().lire(id)
    expect(a).not.toBeNull(); await calme(); expect(await readdir(d)).toEqual([`${id}.json`])
    // Le launcher redémarre : rien n'est redemandé avant une heure.
    vus.length = 0; expect(await neuf().lire(id)).toEqual(a); await calme(); expect(vus).toEqual([])
    // Panne de Mojang : la copie reste.
    t += 3601_000; panne = true
    expect(await neuf().lire(id)).toEqual(a); await vi.waitFor(() => expect(vus).toHaveLength(1))
    // Même adresse : l'image n'est pas retéléchargée, même à la connexion.
    panne = false; vus.length = 0
    expect(await neuf().texture(id, T.replace('http:', 'https:'), false)).toEqual(a); expect(vus).toEqual([])
    // Nouvelle tenue : l'ancienne s'affiche tout de suite, puis on est prévenu.
    t += 3601_000; texture = `${T}2`
    const s = neuf()
    expect(await s.lire(id)).toEqual(a); await vi.waitFor(() => expect(changes).toEqual([id]))
    expect((await s.lire(id))?.image).not.toBe(a!.image); await calme()
    // Une copie abîmée est ignorée, et la déconnexion efface tout.
    await writeFile(join(d, `${id}.json`), '{"image":"PGh0bWw+"}')
    expect((await neuf().lire(id))?.image).not.toBe(a!.image); await calme()
    await s.oublier(); expect(await readdir(d)).toEqual([])
  } finally { await rm(d, { recursive: true, force: true }) }
})

it('annonce une nouvelle actualité une seule fois', () => {
  const vus: string[] = [], v = new Veilleur({ utile: () => true, discret: () => false, montrer: (t, x, p) => { vus.push(`${p} ${t} ${x}`) } })
  const a = (n: string): Actu => ({ id: n, titre: `Titre ${n}`, contenu: '', auteur: '', date: '', etiquette: '', lien: null })
  v.actus([a('1')]); expect(vus).toEqual([])
  v.actus([a('2'), a('1')]); v.actus([a('2'), a('1')]); expect(vus).toEqual(['actus Nouvelle actualité Titre 2'])
  // Retirée puis remise en ligne : ce n'est pas une nouvelle.
  v.actus([a('1')]); v.actus([a('2'), a('1')]); expect(vus).toHaveLength(1)
})

it('interroge le serveur de jeu à chaque fois, et retente avant de le dire fermé', async () => {
  let coups = 0, muet = 0
  const reponse = JSON.stringify({ players: { online: 3, max: 60 }, description: 'Boucle 2' }), corps = Buffer.from(reponse)
  const paquet = Buffer.concat([Buffer.from([0, corps.length]), corps]), srv = createServer(s => {
    coups++; s.on('error', () => {})
    s.on('data', () => { if (muet > 0) { muet--; s.destroy() } else s.end(Buffer.concat([Buffer.from([paquet.length]), paquet])) })
  })
  await new Promise<void>(ok => srv.listen(0, '127.0.0.1', ok))
  const port = (srv.address() as { port: number }).port
  const c = { serveur: { hote: '127.0.0.1', port }, urls: { etat: '', session: '', actus: '', site: '' } } as unknown as Config, m = memoireVide()
  try {
    expect(await lireStatut(c, m)).toMatchObject({ etat: 'en-ligne', joueurs: 3, max: 60, boucle: 'Boucle 2' })
    muet = 1; expect((await lireStatut(c, m, false)).etat).toBe('en-ligne'); expect(coups).toBe(3)
    muet = 2; expect((await lireStatut(c, m, false)).etat).toBe('hors-ligne')
    muet = 1; expect((await lireStatut(c, m, false)).etat).toBe('hors-ligne'); expect(coups).toBe(6)
    expect((await lireStatut(c, m, false)).etat).toBe('en-ligne')
  } finally { srv.close() }
})
