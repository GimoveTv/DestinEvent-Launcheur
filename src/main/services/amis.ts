import { GESTES, type Amis, type Geste, type MessageAmi, type MonPersonnage } from '../../commun/types'
import type { Compte } from './minecraft'
import { ErreurJoueur, estPanneReseau, urlSure } from './reseau'

interface Options {
  site: string
  mojang: string
  compte(): Promise<Compte>
  /** Vrai quand un compte de test peut servir (faux serveur Mojang, en développement). */
  essai: boolean
  demander?: typeof fetch
}
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/**
 * Amis et messages. Le site nous reconnaît comme un serveur Minecraft reconnaît un joueur : il donne un défi, on l'annonce à Mojang.
 * Le jeton Minecraft ne part donc que chez Mojang. La session du site reste en mémoire.
 */
export class Communaute {
  private session: { uuid: string; jeton: string } | null = null
  private entree: Promise<string> | null = null
  constructor(private o: Options) {}

  async quitter(): Promise<void> {
    const s = this.session
    this.session = null
    if (s) await this.envoyer('DELETE', '/connexion', undefined, s.jeton).catch(() => {})
  }
  /** Le site reconnaît un compte du staff. */
  async staff(): Promise<boolean> { return (await this.appeler<{ staff: boolean }>('GET', '/moi')).staff === true }
  async personnage(): Promise<MonPersonnage | null> { return (await this.appeler<{ personnage?: MonPersonnage | null }>('GET', '/moi')).personnage ?? null }
  amis(): Promise<Amis> { return this.appeler('GET', '/amis') }
  async ajouter(pseudo: string): Promise<'ami' | 'demande'> {
    if (!/^\w{3,16}$/.test(pseudo)) throw new ErreurJoueur('Un pseudo Minecraft fait 3 à 16 lettres, chiffres ou tirets bas.')
    return (await this.appeler<{ etat: 'ami' | 'demande' }>('POST', '/amis', { pseudo })).etat
  }
  async agir(uuid: string, geste: Geste): Promise<void> {
    if (!UUID.test(uuid) || !GESTES.includes(geste)) throw new ErreurJoueur('Demande invalide.')
    await this.appeler('POST', `/amis/${uuid}/${geste}`, {})
  }
  async messages(uuid: string): Promise<MessageAmi[]> {
    if (!UUID.test(uuid)) throw new ErreurJoueur('Demande invalide.')
    return this.appeler('GET', `/messages/${uuid}`)
  }
  async ecrire(uuid: string, texte: string): Promise<MessageAmi> {
    const t = String(texte).trim()
    if (!UUID.test(uuid) || !t) throw new ErreurJoueur('Le message est vide.')
    if ([...t].length > 500) throw new ErreurJoueur('500 caractères au plus.')
    return this.appeler('POST', `/messages/${uuid}`, { texte: t })
  }

  private async appeler<T>(methode: string, chemin: string, corps?: object): Promise<T> {
    const c = await this.o.compte()
    if (this.session?.uuid !== c.uuid) this.session = null
    for (let essai = 0; ; essai++) {
      const jeton = this.session?.jeton ?? await (this.entree ??= this.entrer(c).finally(() => { this.entree = null }))
      const r = await this.envoyer(methode, chemin, corps, jeton)
      if (r.status === 401 && essai === 0) { this.session = null; continue }
      return this.lire<T>(r)
    }
  }
  private async entrer(c: Compte): Promise<string> {
    if (c.test && !this.o.essai) throw new ErreurJoueur('Les amis demandent une connexion Microsoft.')
    const { defi } = await this.lire<{ defi: string }>(await this.envoyer('POST', '/connexion/debut', {}))
    const j = await this.partir(`${this.o.mojang}/session/minecraft/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessToken: c.jeton, selectedProfile: c.uuid.replaceAll('-', ''), serverId: defi.slice(0, 40) }) })
    if (!j.ok) throw new ErreurJoueur(j.status === 429 ? 'Mojang demande de patienter un peu.' : "Mojang n'a pas confirmé ton compte. Reconnecte-toi.")
    const s = await this.lire<{ session: string }>(await this.envoyer('POST', '/connexion/fin', { defi, pseudo: c.pseudo }))
    this.session = { uuid: c.uuid, jeton: s.session }
    return s.session
  }
  private envoyer(methode: string, chemin: string, corps?: object, jeton?: string): Promise<Response> {
    return this.partir(`${this.o.site}/api${chemin}`, { method: methode, headers: { ...(corps ? { 'Content-Type': 'application/json' } : {}), ...(jeton ? { 'X-Destin-Session': jeton } : {}) }, body: corps && JSON.stringify(corps) })
  }
  private async partir(url: string, o: RequestInit): Promise<Response> {
    try { return await (this.o.demander ?? fetch)(urlSure(url), { ...o, redirect: 'error', signal: AbortSignal.timeout(10000) }) }
    catch (e) { if (estPanneReseau(e)) throw new ErreurJoueur('Les amis ne répondent pas. Nouvel essai dans un instant.'); throw e }
  }
  private async lire<T>(r: Response): Promise<T> {
    const o = await r.json().catch(() => null) as { erreur?: unknown } | null
    if (r.ok && o !== null) return o as T
    throw new ErreurJoueur(typeof o?.erreur === 'string' ? o.erreur : "Le site n'a pas pu répondre. Réessaie plus tard.")
  }
}
