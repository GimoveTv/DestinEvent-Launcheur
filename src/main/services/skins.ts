import type { Skin } from '../../commun/types'
import { urlSure } from './reseau'

const DUREE = 3600_000, ECHEC = 60_000, TAILLE = 100_000, ENSEMBLE = 4, GARDES = 300

/** Lit la réponse publique de Mojang : l'adresse de la texture et la forme des bras. */
export function lireProfil(o: unknown): { url: string; fin: boolean } | null {
  try {
    const p = (o as { properties: { name: string; value: string }[] }).properties.find(x => x.name === 'textures')
    const s = JSON.parse(Buffer.from(p!.value, 'base64').toString('utf8')).textures.SKIN as { url: string; metadata?: { model?: string } }
    const u = new URL(s.url)
    if (u.hostname !== 'textures.minecraft.net') return null
    u.protocol = 'https:'
    return { url: u.href, fin: s.metadata?.model === 'slim' }
  } catch { return null }
}

/** Vérifie que l'image est bien un skin (PNG de 64 × 64, ou 64 × 32 pour les plus anciens). */
export function lireImage(b: Buffer, fin: boolean): Skin | null {
  if (b.length < 33 || b.length > TAILLE || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(16) !== 64) return null
  const h = b.readUInt32BE(20)
  return h === 64 || h === 32 ? { image: `data:image/png;base64,${b.toString('base64')}`, fin, ancien: h === 32 } : null
}

/** Skins des autres joueurs, demandés à Mojang et gardés une heure en mémoire. Un échec donne null : l'interface montre une tête neutre. */
export class Skins {
  private connus = new Map<string, { fin: number; skin: Promise<Skin | null> }>()
  private actifs = 0
  private file: (() => void)[] = []
  constructor(private mojang: string, private demander: typeof fetch = fetch, private maintenant = Date.now) {}

  lire(uuid: string): Promise<Skin | null> {
    const id = uuid.replaceAll('-', '').toLowerCase()
    if (!/^[0-9a-f]{32}$/.test(id)) return Promise.resolve(null)
    const c = this.connus.get(id)
    if (c && c.fin > this.maintenant()) return c.skin
    this.connus.delete(id)
    if (this.connus.size >= GARDES) this.connus.delete(this.connus.keys().next().value!)
    const entree = { fin: Infinity, skin: this.tour(() => this.chercher(id)).catch(() => undefined).then(s => {
      entree.fin = this.maintenant() + (s === undefined ? ECHEC : DUREE)
      return s ?? null
    }) }
    this.connus.set(id, entree)
    return entree.skin
  }

  /** Le joueur vient de changer de skin : Mojang met du temps à le montrer, on garde le nouveau. */
  poser(uuid: string, s: Skin): void { this.connus.set(uuid.replaceAll('-', '').toLowerCase(), { fin: this.maintenant() + DUREE, skin: Promise.resolve(s) }) }

  /** Quatre demandes à la fois au plus : Mojang limite les rafales. */
  private async tour<T>(f: () => Promise<T>): Promise<T> {
    if (this.actifs >= ENSEMBLE) await new Promise<void>(ok => this.file.push(ok))
    else this.actifs++
    try { return await f() } finally { const suivant = this.file.shift(); if (suivant) suivant(); else this.actifs-- }
  }
  private async chercher(id: string): Promise<Skin | null> {
    const lire = async (url: string): Promise<Response> => {
      const r = await this.demander(urlSure(url), { redirect: 'error', signal: AbortSignal.timeout(8000) })
      if (!r.ok) throw new Error(`Réponse ${r.status}`)
      return r
    }
    const r = await lire(`${this.mojang}/session/minecraft/profile/${id}`)
    if (r.status === 204) return null // compte inconnu de Mojang
    const p = lireProfil(await r.json())
    return p && lireImage(Buffer.from(await (await lire(p.url)).arrayBuffer()), p.fin)
  }
}
