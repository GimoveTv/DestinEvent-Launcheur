import { describe, expect, it, vi } from 'vitest'
import { lireImage, lireProfil, Skins } from '../src/main/services/skins'

const profil = (url: string, model?: string): object => ({ properties: [{ name: 'textures', value: Buffer.from(JSON.stringify({ textures: { SKIN: { url, ...(model && { metadata: { model } }) } } })).toString('base64') }] })
const png = (l = 64, h = 64): Buffer => { const b = Buffer.alloc(60); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(l, 16); b.writeUInt32BE(h, 20); return b }
const T = 'http://textures.minecraft.net/texture/abc', uuid = (n: number): string => `11111111-1111-1111-1111-${String(n).padStart(12, '0')}`

describe('skins des joueurs', () => {
  it('ne lit que les textures de Mojang, en https', () => {
    expect(lireProfil(profil(T, 'slim'))).toEqual({ url: T.replace('http:', 'https:'), fin: true })
    expect(lireProfil(profil(T))?.fin).toBe(false)
    expect(lireProfil(profil('https://ailleurs.test/x'))).toBeNull(); expect(lireProfil(null)).toBeNull(); expect(lireProfil({ properties: [] })).toBeNull()
  })
  it('refuse une image qui n\'est pas un skin', () => {
    expect(lireImage(png(), false)?.ancien).toBe(false); expect(lireImage(png(64, 32), false)?.ancien).toBe(true)
    for (const b of [png(128, 128), png(64, 63), Buffer.from('<html>'), Buffer.alloc(200)]) expect(lireImage(b, false)).toBeNull()
  })
  it('garde le skin une heure, et réessaie un échec après une minute', async () => {
    let t = 0, panne = true
    const f = vi.fn(async (u: string) => panne ? new Response('', { status: 429 }) : u.includes('/profile/') ? Response.json(profil(T)) : new Response(new Uint8Array(png())))
    const s = new Skins('https://mojang.test', f as unknown as typeof fetch, () => t)
    expect(await s.lire(uuid(1))).toBeNull(); expect(await s.lire(uuid(1))).toBeNull(); expect(f).toHaveBeenCalledTimes(1)
    panne = false; t = 61_000
    expect((await s.lire(uuid(1)))?.image).toMatch(/^data:image\/png/); await s.lire(uuid(1).replaceAll('-', '')); expect(f).toHaveBeenCalledTimes(3)
    // Après une heure, seul le profil est relu : même adresse, même image.
    t += 3601_000; await s.lire(uuid(1)); await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(4))
    expect(await s.lire('../autre')).toBeNull(); expect(f).toHaveBeenCalledTimes(4)
  })
  it('ne pose jamais plus de quatre demandes à la fois', async () => {
    let n = 0, max = 0
    const f = async (u: string): Promise<Response> => { max = Math.max(max, ++n); await new Promise(r => setTimeout(r, 2)); n--; return u.includes('/profile/') ? Response.json(profil(T)) : new Response(new Uint8Array(png())) }
    const s = new Skins('https://mojang.test', f as unknown as typeof fetch)
    const l = await Promise.all(Array.from({ length: 20 }, (_, i) => s.lire(uuid(i))))
    expect(l.every(Boolean)).toBe(true); expect(max).toBe(4)
  })
})
