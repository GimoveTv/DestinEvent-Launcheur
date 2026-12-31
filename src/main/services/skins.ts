import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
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

interface Garde { quand: number; url: string; skin: Skin }
const nu = (uuid: string): string => uuid.replaceAll('-', '').toLowerCase()

/**
 * Skins des joueurs, demandés à Mojang et gardés sur le disque. Une copie s'affiche tout de suite ; après une heure, elle est
 * vérifiée derrière, et « change » prévient si le joueur a changé de tenue. Sans copie, un échec donne null : l'interface montre une tête neutre.
 */
export class Skins {
  private connus = new Map<string, { fin: number; skin: Promise<Skin | null> }>()
  private gardes = new Map<string, Garde>()
  private actifs = 0
  private file: (() => void)[] = []
  /** Change à chaque oubli : une réponse en route n'écrit plus rien. */
  private epoque = 0
  constructor(private mojang: string, private demander: typeof fetch = fetch, private maintenant = Date.now, private dossier: string | null = null, private change: (uuid: string, s: Skin) => void = () => {}) {}

  lire(uuid: string): Promise<Skin | null> {
    const id = nu(uuid)
    if (!/^[0-9a-f]{32}$/.test(id)) return Promise.resolve(null)
    const c = this.connus.get(id)
    if (c && c.fin > this.maintenant()) return c.skin
    const entree = { fin: Infinity, skin: Promise.resolve<Skin | null>(null) }
    entree.skin = this.obtenir(id, entree)
    this.retenir(id, entree)
    return entree.skin
  }

  /** Le joueur vient de changer de skin : Mojang met du temps à le montrer, on garde le nouveau. */
  poser(uuid: string, s: Skin): void {
    const id = nu(uuid)
    this.retenir(id, { fin: this.maintenant() + DUREE, skin: Promise.resolve(s) })
    void this.garder(id, '', s)
  }

  /** Skin dont on connaît déjà l'adresse, comme celui du compte à la connexion : rien n'est retéléchargé s'il n'a pas changé, et la copie sert en cas de panne. */
  async texture(uuid: string, url: string, fin: boolean): Promise<Skin | null> {
    const id = nu(uuid), g = await this.relire(id)
    try {
      const s = g?.url === url && g.skin.fin === fin ? g.skin : await this.image(url, fin)
      if (!s) return g?.skin ?? null
      this.retenir(id, { fin: this.maintenant() + DUREE, skin: Promise.resolve(s) })
      await this.garder(id, url, s)
      return s
    } catch { return g?.skin ?? null }
  }

  /** À la déconnexion : la liste des skins gardés dirait qui sont les amis. */
  async oublier(): Promise<void> {
    this.epoque++
    this.connus.clear(); this.gardes.clear()
    if (this.dossier) for (const n of await readdir(this.dossier).catch(() => [])) if (/^[0-9a-f]{32}\.json/.test(n)) await rm(join(this.dossier, n), { force: true }).catch(() => {})
  }

  private retenir(id: string, e: { fin: number; skin: Promise<Skin | null> }): void {
    this.connus.delete(id)
    if (this.connus.size >= GARDES) this.connus.delete(this.connus.keys().next().value!)
    this.connus.set(id, e)
  }
  private async obtenir(id: string, entree: { fin: number; skin: Promise<Skin | null> }): Promise<Skin | null> {
    const epoque = this.epoque, g = await this.relire(id), age = g ? this.maintenant() - g.quand : Infinity
    if (g && age >= 0 && age < DUREE) { entree.fin = g.quand + DUREE; return g.skin }
    const demande = this.tour(() => this.chercher(id, g)).catch(() => undefined).then(async s => {
      entree.fin = this.maintenant() + (s === undefined ? ECHEC : DUREE)
      if (!s || epoque !== this.epoque || this.connus.get(id) !== entree) return s
      if (g) entree.skin = Promise.resolve(s.skin)
      if (g && (s.skin.image !== g.skin.image || s.skin.fin !== g.skin.fin)) this.change(id, s.skin)
      await this.garder(id, s.url, s.skin)
      return s
    })
    return g ? g.skin : (await demande)?.skin ?? null
  }
  private fichier = (id: string): string => join(this.dossier!, `${id}.json`)
  private async relire(id: string): Promise<Garde | null> {
    const g = this.gardes.get(id)
    if (g || !this.dossier) return g ?? null
    try {
      const o = JSON.parse(await readFile(this.fichier(id), 'utf8')) as { quand: unknown; url: unknown; fin: unknown; image: unknown }
      // Le fichier a pu être abîmé ou modifié : l'image repasse par les mêmes contrôles que celles de Mojang.
      const skin = lireImage(Buffer.from(String(o.image), 'base64'), o.fin === true)
      return skin ? { quand: Number(o.quand) || 0, url: String(o.url ?? ''), skin } : null
    } catch { return null }
  }
  private async garder(id: string, url: string, skin: Skin): Promise<void> {
    if (!/^[0-9a-f]{32}$/.test(id)) return
    const g = { quand: this.maintenant(), url, skin }, epoque = this.epoque
    this.gardes.delete(id); this.gardes.set(id, g)
    if (this.gardes.size > GARDES) this.gardes.delete(this.gardes.keys().next().value!)
    if (!this.dossier) return
    const f = this.fichier(id), essai = `${f}.${process.pid}-${Math.random().toString(36).slice(2)}`
    try {
      await mkdir(this.dossier, { recursive: true })
      await writeFile(essai, JSON.stringify({ quand: g.quand, url, fin: skin.fin, image: skin.image.slice(skin.image.indexOf(',') + 1) }))
      if (epoque === this.epoque) await rename(essai, f); else await rm(essai, { force: true })
      await this.elaguer()
    } catch { await rm(essai, { force: true }).catch(() => {}) } // disque plein : on s'en passe
  }
  /** Trois cents joueurs au plus : les plus anciens s'en vont. */
  private async elaguer(): Promise<void> {
    const l = await readdir(this.dossier!)
    if (l.length <= GARDES) return
    const dates = await Promise.all(l.map(async n => ({ n, t: await stat(join(this.dossier!, n)).then(s => s.mtimeMs, () => 0) })))
    for (const { n } of dates.sort((a, b) => a.t - b.t).slice(0, l.length - GARDES)) await rm(join(this.dossier!, n), { force: true }).catch(() => {})
  }

  /** Quatre demandes à la fois au plus : Mojang limite les rafales. */
  private async tour<T>(f: () => Promise<T>): Promise<T> {
    if (this.actifs >= ENSEMBLE) await new Promise<void>(ok => this.file.push(ok))
    else this.actifs++
    try { return await f() } finally { const suivant = this.file.shift(); if (suivant) suivant(); else this.actifs-- }
  }
  private async telecharger(url: string): Promise<Response> {
    const r = await this.demander(urlSure(url), { redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error(`Réponse ${r.status}`)
    return r
  }
  private image = async (url: string, fin: boolean): Promise<Skin | null> => lireImage(Buffer.from(await (await this.telecharger(url)).arrayBuffer()), fin)
  private async chercher(id: string, g: Garde | null): Promise<{ url: string; skin: Skin } | null> {
    const r = await this.telecharger(`${this.mojang}/session/minecraft/profile/${id}`)
    if (r.status === 204) return null // compte inconnu de Mojang
    const p = lireProfil(await r.json())
    if (!p) return null
    // Une texture ne change jamais d'image : même adresse, même skin.
    const skin = g?.url === p.url ? (g.skin.fin === p.fin ? g.skin : { ...g.skin, fin: p.fin }) : await this.image(p.url, p.fin)
    return skin && { url: p.url, skin }
  }
}