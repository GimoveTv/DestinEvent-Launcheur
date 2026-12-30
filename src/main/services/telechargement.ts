import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, readFileSync } from 'node:fs'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { finished } from 'node:stream/promises'
import type { Etape, Progression } from '../../commun/types'
import { ErreurHttp, ErreurJoueur, urlSure } from './reseau'

export interface Tache {
  url: string
  chemin: string
  sha1?: string
  taille?: number
  /** Toujours recalculer le SHA-1 (mods), au lieu de se fier à la date du fichier déjà vérifié. */
  strict?: boolean
}
type Trace = Record<string, [taille: number, date: number, sha1: string]>

export async function sha1(chemin: string): Promise<string> {
  const h = createHash('sha1')
  for await (const b of createReadStream(chemin, { highWaterMark: 1 << 20 })) h.update(b as Buffer)
  return h.digest('hex')
}

export async function enParallele<T>(liste: T[], n: number, f: (x: T) => Promise<void>): Promise<void> {
  let i = 0, echec = false
  await Promise.all(Array.from({ length: Math.min(n, liste.length) }, async () => {
    while (i < liste.length && !echec) try { await f(liste[i++]!) } catch (e) { echec = true; throw e }
  }))
}

export class Telechargeur {
  private trace: Trace = {}
  private dernierEnvoi = 0
  constructor(private fichierTrace: string, readonly signal: AbortSignal, private envoyer: (p: Progression) => void, private noter: (t: string) => void, private toutVerifier = false) {
    try { this.trace = JSON.parse(readFileSync(fichierTrace, 'utf8')) } catch { /* première fois */ }
  }

  progres(etape: Etape, libelle: string, detail = '', part: number | null = null, vitesse = 0, force = true): void {
    const t = Date.now()
    if (!force && t - this.dernierEnvoi < 120) return
    this.dernierEnvoi = t
    this.envoyer({ etape, libelle, detail, part, vitesse })
  }

  private async valide(t: Tache): Promise<boolean> {
    const s = await stat(t.chemin).catch(() => null)
    if (!s?.isFile() || (t.taille !== undefined && s.size !== t.taille)) return false
    if (!t.sha1) return true
    const v = this.trace[t.chemin]
    if (!t.strict && !this.toutVerifier && v && v[0] === s.size && v[1] === s.mtimeMs && v[2] === t.sha1) return true
    if (await sha1(t.chemin) !== t.sha1) return false
    this.trace[t.chemin] = [s.size, s.mtimeMs, t.sha1]
    return true
  }

  /** Vérifie chaque fichier puis télécharge ce qui manque ou a changé. Renvoie le nombre de fichiers téléchargés. */
  async assurer(nom: string, taches: Tache[]): Promise<number> {
    const manquants: Tache[] = []
    let vus = 0
    await enParallele(taches, 8, async t => {
      this.signal.throwIfAborted()
      if (!await this.valide(t)) manquants.push(t)
      this.progres('verification', `Vérification : ${nom}`, `${++vus} / ${taches.length} fichiers`, vus / taches.length, 0, vus === taches.length)
    })
    if (manquants.length) {
      const total = manquants.reduce((s, t) => s + (t.taille ?? 0), 0)
      let recus = 0, finis = 0
      const points: [number, number][] = [[Date.now(), 0]]
      const avance = (n: number, force = false): void => {
        recus += n
        const maintenant = Date.now()
        if (maintenant - points.at(-1)![0] > 250) points.push([maintenant, recus])
        while (points.length > 12) points.shift()
        const [t0, o0] = points[0]!
        const mo = (o: number): string => (o / 1e6).toFixed(o < 1e7 ? 1 : 0).replace('.', ',')
        this.progres('telechargement', `Téléchargement : ${nom}`, total ? `${finis} / ${manquants.length} fichiers · ${mo(recus)} / ${mo(total)} Mo` : `${finis} / ${manquants.length} fichiers`,
          total ? Math.min(1, recus / total) : finis / manquants.length, maintenant - t0 > 400 ? Math.max(0, (recus - o0) * 1000 / (maintenant - t0)) : 0, force)
      }
      this.noter(`${nom} : ${manquants.length} fichier(s) à télécharger`)
      await enParallele(manquants, 10, async t => { await this.recuperer(t, avance); finis++; avance(0, finis === manquants.length) })
    }
    await this.garderTrace()
    return manquants.length
  }

  private async garderTrace(): Promise<void> {
    await mkdir(dirname(this.fichierTrace), { recursive: true })
    await writeFile(this.fichierTrace, JSON.stringify(this.trace))
  }

  private async recuperer(t: Tache, avance: (n: number) => void): Promise<void> {
    await mkdir(dirname(t.chemin), { recursive: true })
    const partiel = `${t.chemin}.part`
    for (let essai = 1; ; essai++) {
      let recus = 0
      const muet = new AbortController()
      let garde = setTimeout(() => muet.abort(), 20000)
      try {
        const r = await fetch(urlSure(t.url), { signal: AbortSignal.any([this.signal, muet.signal]) })
        if (!r.ok) await r.body?.cancel()
        if (!r.ok || !r.body) throw new ErreurHttp(r.status, t.url)
        const h = createHash('sha1'), sortie = createWriteStream(partiel)
        const fermee = finished(sortie)
        fermee.catch(() => {})
        try {
          for await (const b of r.body as unknown as AsyncIterable<Uint8Array>) {
            clearTimeout(garde); garde = setTimeout(() => muet.abort(), 20000)
            h.update(b); recus += b.length; avance(b.length)
            if (t.taille !== undefined && recus > t.taille) throw new Error('fichier plus gros que prévu')
            if (!sortie.write(b)) await Promise.race([new Promise<void>(ok => sortie.once('drain', ok)), fermee])
          }
        } finally { sortie.end(); await fermee.catch(() => {}) }
        await fermee
        const trouve = h.digest('hex')
        if (t.taille !== undefined && recus !== t.taille) throw new Error('fichier incomplet')
        if (t.sha1 && trouve !== t.sha1) throw new Error('empreinte SHA-1 différente')
        await rename(partiel, t.chemin)
        const s = await stat(t.chemin)
        this.trace[t.chemin] = [s.size, s.mtimeMs, trouve]
        return
      } catch (e) {
        avance(-recus)
        await rm(partiel, { force: true }).catch(() => {})
        this.signal.throwIfAborted()
        const cause = e instanceof Error ? e.message : String(e)
        this.noter(`Essai ${essai} raté pour ${basename(t.chemin)} : ${cause}`)
        if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw new ErreurJoueur('Ton disque est plein. Libère quelques Go puis relance.')
        if (['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw new ErreurJoueur(`Windows bloque « ${basename(t.chemin)} ». Ferme Minecraft s'il est ouvert, puis réessaie.`)
        if (essai >= 4) throw new ErreurJoueur(`Impossible de télécharger « ${basename(t.chemin)} » (${cause}). Vérifie ta connexion et réessaie.`)
        await new Promise(ok => setTimeout(ok, 700 * essai))
      } finally { clearTimeout(garde) }
    }
  }
}