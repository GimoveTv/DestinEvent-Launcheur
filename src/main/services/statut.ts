import { resolveSrv } from 'node:dns/promises'
import { connect } from 'node:net'
import type { Config } from '../config'
import type { Actu, Fermeture, Regie, Statut } from '../../commun/types'
import { lireJson, urlSure } from './reseau'

const varint = (n: number): Buffer => { const o: number[] = []; n >>>= 0; do { const b = n & 127; n >>>= 7; o.push(n ? b | 128 : b) } while (n); return Buffer.from(o) }
const lireVarint = (b: Buffer, i: number): [valeur: number, suite: number] | null => {
  let v = 0
  for (let k = 0; k < 5; k++) { if (i + k >= b.length) return null; v |= (b[i + k]! & 127) << (7 * k); if (!(b[i + k]! & 128)) return [v, i + k + 1] }
  throw new Error('réponse illisible')
}

type Texte = string | { text?: string; translate?: string; extra?: Texte[] } | Texte[]
export const texteBrut = (t: Texte | undefined): string => (!t ? '' : typeof t === 'string' ? t : Array.isArray(t) ? t.map(texteBrut).join('') : (t.text ?? '') + (t.extra ?? []).map(texteBrut).join('')).replace(/§./g, '').trim()

interface ReponsePing { players?: { online: number; max: number }; description?: Texte }

/** Interroge le serveur Minecraft comme le fait la liste multijoueur. */
export async function ping(hote: string, port: number, delai = 5000): Promise<ReponsePing> {
  if (port === 25565 && /[a-z]/i.test(hote) && hote !== 'localhost') {
    const srv = (await resolveSrv(`_minecraft._tcp.${hote}`).catch(() => []))[0]
    if (srv) { hote = srv.name; port = srv.port }
  }
  return new Promise((ok, non) => {
    const s = connect({ host: hote, port })
    let recu: Buffer = Buffer.alloc(0)
    const fin = (e: Error | null, v?: ReponsePing): void => { clearTimeout(garde); s.destroy(); if (e) non(e); else ok(v!) }
    const garde = setTimeout(() => fin(new Error('délai dépassé')), delai)
    s.on('error', e => fin(e)).on('close', () => fin(new Error('connexion fermée')))
    s.on('connect', () => {
      const h = Buffer.from(hote), p = Buffer.alloc(2); p.writeUInt16BE(port)
      const corps = Buffer.concat([varint(0), varint(767), varint(h.length), h, p, varint(1)])
      s.write(Buffer.concat([varint(corps.length), corps, Buffer.from([1, 0])]))
    })
    s.on('data', (b: Buffer) => {
      try {
        recu = Buffer.concat([recu, b])
        if (recu.length > 2 ** 20) throw new Error('réponse trop longue')
        const taille = lireVarint(recu, 0); if (!taille || recu.length < taille[1] + taille[0]) return
        const id = lireVarint(recu, taille[1])!, long = lireVarint(recu, id[1])!
        fin(null, JSON.parse(recu.subarray(long[1], long[1] + long[0]).toString('utf8')))
      } catch (e) { fin(e as Error) }
    })
  })
}

interface EtatDistant { maintenance?: boolean; maintenance_message?: string; boucle?: unknown; phase?: unknown }
const sansHtml = (t: unknown): string => String(t ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').trim()

export const lireDirect = async (c: Config): Promise<{ n: string; t: string; s: string }> => { const o = await lireJson<{ n?: unknown; t?: unknown; s?: unknown }>(`${c.urls.site}/direct.json`, { cache: 'no-store' }, 5000); return { n: String(o.n ?? ''), t: String(o.t ?? ''), s: String(o.s ?? '') } }

/** Rien si le launcher est ouvert. Une panne du site lève une erreur : elle ne ferme ni ne rouvre le launcher. */
export function lireFermeture(o: unknown): Fermeture | null {
  const e = o as { fermeture?: { launcher?: unknown; titre?: unknown; texte?: unknown } | null; liens?: { discord?: unknown } } | null
  if (e?.fermeture?.launcher !== true) return null
  let discord: string | null = null
  try { if (e.liens?.discord) discord = urlSure(String(e.liens.discord)) } catch { /* lien douteux : ignoré */ }
  return { titre: sansHtml(e.fermeture.titre).slice(0, 80) || 'Maintenance', texte: sansHtml(e.fermeture.texte).slice(0, 2000) || 'DestinEvent est en maintenance.', discord }
}
/** Maintenance, annonce et compte à rebours. « recu » : l'heure de ce PC au moment où le site a répondu. */
export function lireRegie(o: unknown, recu = Date.now()): Regie {
  const e = o as { heure?: unknown; diffusion?: { id?: unknown; texte?: unknown; ton?: unknown } | null; decompte?: { titre?: unknown; texte?: unknown; fin?: unknown } | null } | null
  const texte = sansHtml(e?.diffusion?.texte).slice(0, 200), heure = Number(e?.heure), fin = Number(e?.decompte?.fin)
  return {
    fermeture: lireFermeture(o),
    diffusion: texte ? { id: String(e!.diffusion!.id ?? texte), texte, alerte: e!.diffusion!.ton === 'alerte' } : null,
    // L'heure du site fait foi : un PC mal réglé voit quand même la bonne seconde.
    decompte: e?.decompte && heure > 0 && fin > 0 ? { titre: sansHtml(e.decompte.titre).slice(0, 60) || 'Ouverture des portes', texte: sansHtml(e.decompte.texte).slice(0, 200), fin: Math.round(recu + (fin - heure) * 1000) } : null
  }
}
export async function recupererRegie(c: Config): Promise<Regie> {
  if (!c.urls.etat) return { fermeture: null, diffusion: null, decompte: null }
  const t0 = Date.now(), o = await lireJson(c.urls.etat, { cache: 'no-store' }, 8000)
  return lireRegie(o, (t0 + Date.now()) / 2)
}

/** Ce qu'on sait déjà entre deux lectures : le serveur de jeu est interrogé à chaque fois, le site toutes les trente secondes. */
export interface Memoire { quand: number; etat: EtatDistant | null; session: EtatDistant | null; enLigne: boolean }
export const memoireVide = (): Memoire => ({ quand: 0, etat: null, session: null, enLigne: false })

export async function lireStatut(c: Config, m: Memoire = memoireVide(), frais = true): Promise<Statut> {
  const lire = (url: string): Promise<EtatDistant | null> => url ? lireJson<EtatDistant>(url, { cache: 'no-store' }, 8000).catch(() => null) : Promise.resolve(null)
  const relire = frais || Math.abs(Date.now() - m.quand) > 30000, etat = relire ? lire(c.urls.etat) : m.etat
  const joindre = (): ReturnType<typeof ping> => ping(c.serveur.hote, c.serveur.port, 4000)
  const [distant, jeu, session] = await Promise.all([
    etat,
    // Un paquet perdu ne ferme pas le serveur : s'il répondait juste avant, on lui laisse une seconde chance.
    joindre().catch(() => m.enLigne ? new Promise(ok => setTimeout(ok, 1000)).then(joindre).catch(() => null) : null),
    !relire ? m.session : c.urls.session === c.urls.etat ? etat : lire(c.urls.session)
  ])
  if (relire) Object.assign(m, { quand: Date.now(), etat: distant, session })
  m.enLigne = !!jeu
  const message = texteBrut(jeu?.description)
  const boucle = session?.boucle ? `Boucle ${String(session.boucle).slice(0, 4)}${session.phase ? ` · ${String(session.phase).slice(0, 40)}` : ''}` : /boucle\s+\d+/i.exec(message)?.[0] ?? null
  const joueurs = { joueurs: jeu?.players?.online ?? 0, max: jeu?.players?.max ?? 0 }
  if (distant?.maintenance) return { etat: 'maintenance', ...joueurs, message: sansHtml(distant.maintenance_message) || 'Le serveur est en maintenance.', boucle: null }
  return { etat: jeu ? 'en-ligne' : 'hors-ligne', ...joueurs, message, boucle }
}

/** Accepte les actus du panneau actuel (title, content…) ; « tag » et « link » sont facultatifs. */
export function lireActus(brut: unknown): Actu[] {
  if (!Array.isArray(brut)) return []
  return brut.filter(a => a && typeof a === 'object' && (a.title || a.content)).slice(0, 30).map(a => {
    let lien: string | null = null
    try { if (a.link) lien = urlSure(String(a.link)) } catch { /* lien douteux : ignoré */ }
    const d = new Date(a.publish_date)
    return { id: String(a.id ?? `${a.publish_date}${a.title}`).slice(0, 200).replaceAll(',', ' '), titre: sansHtml(a.title).slice(0, 120), contenu: sansHtml(a.content).slice(0, 1500), auteur: sansHtml(a.author).slice(0, 40), etiquette: sansHtml(a.tag).slice(0, 24), date: isNaN(+d) ? '' : d.toISOString(), lien }
  }).sort((x, y) => y.date.localeCompare(x.date))
}
export const recupererActus = async (c: Config): Promise<Actu[]> => c.urls.actus ? lireActus(await lireJson(c.urls.actus, { cache: 'no-store' }, 8000)) : []