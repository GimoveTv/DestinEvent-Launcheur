import { CryptoProvider, LogLevel, PublicClientApplication, type AccountInfo, type AuthenticationResult, type ICachePlugin } from '@azure/msal-node'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { Profil } from '../../commun/types'
import type { Compte } from './minecraft'
import { ErreurHttp, ErreurJoueur, estPanneReseau, lireJson } from './reseau'

/** Chiffrement fourni par Windows (DPAPI, via safeStorage d'Electron) : seul ce compte Windows peut relire la session. */
export interface Coffre { disponible(): boolean; chiffrer(t: string): Buffer; dechiffrer(b: Buffer): string }

const PORTEE = ['XboxLive.signin']
const page = (titre: string, texte: string): string => `<!doctype html><html lang="fr"><meta charset="utf-8"><title>DestinEvent</title><body style="background:#08070a;color:#e9e4d8;font:18px system-ui;display:grid;place-content:center;height:100vh;margin:0;text-align:center"><h1 style="color:#c3202f;letter-spacing:.06em">${titre}</h1><p>${texte}</p></body></html>`

const XERR: Record<string, string> = {
  2148916233: "Ce compte Microsoft n'a pas de profil Xbox. Crée-le gratuitement sur xbox.com, puis reconnecte-toi.",
  2148916235: "Xbox Live n'est pas disponible dans le pays de ce compte.",
  2148916236: "Ce compte doit d'abord passer la vérification d'âge sur xbox.com.",
  2148916237: "Ce compte doit d'abord passer la vérification d'âge sur xbox.com.",
  2148916238: "Ce compte est un compte enfant : un parent doit l'ajouter à une famille Microsoft."
}

/** Traduit une panne technique en une phrase utile au joueur. */
export function expliquer(e: unknown): string {
  if (e instanceof ErreurJoueur) return e.message
  if (estPanneReseau(e)) return 'Pas de réponse du réseau. Vérifie ta connexion internet et réessaie.'
  const t = e instanceof Error ? `${(e as { errorCode?: string }).errorCode ?? ''} ${e.message}` : String(e)
  if (/access_denied|user_cancel/i.test(t)) return 'Connexion annulée dans la fenêtre Microsoft.'
  if (/unauthorized_client|invalid_client|AADSTS700016|AADSTS50011|AADSTS7000218|redirect_uri/i.test(t)) return "Le launcher est mal relié à Microsoft (CLIENT_ID ou adresse de retour). Préviens le staff."
  return `Une erreur est survenue : ${e instanceof Error ? e.message : String(e)}`
}

/** Lit l'adresse de retour de Microsoft : le code, ou la raison du refus. */
export function lireRetour(adresse: string, etat: string): string {
  const q = new URL(adresse).searchParams, erreur = q.get('error'), code = q.get('code')
  if (erreur) throw new Error(`${erreur} ${q.get('error_description') ?? ''}`.trim())
  if (!code || q.get('state') !== etat) throw new ErreurJoueur('Réponse de Microsoft inattendue. Réessaie.')
  return code
}

/** Ouvre la page Microsoft dans le launcher et renvoie l'adresse de retour. */
export type FenetreConnexion = (url: string, retour: string, signal: AbortSignal) => Promise<string>

export const uuidTest = (pseudo: string): string => {
  const h = createHash('md5').update(`OfflinePlayer:${pseudo}`).digest()
  h[6] = (h[6]! & 0x0f) | 0x30; h[8] = (h[8]! & 0x3f) | 0x80
  return h.toString('hex')
}

interface ProfilMojang { id: string; name: string; skins?: { state: string; url: string; variant?: string }[] }
type Requete = <T>(url: string, options?: RequestInit) => Promise<T>

/** Jeton Microsoft → Xbox Live → XSTS → Minecraft → profil. */
export async function versMinecraft(jetonMs: string, lire: Requete = lireJson): Promise<{ jeton: string; expire: number; profil: ProfilMojang }> {
  const poster = <T>(url: string, corps: unknown): Promise<T> => lire<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(corps) })
  type Xbl = { Token: string; DisplayClaims: { xui: { uhs: string }[] } }
  const xbl = await poster<Xbl>('https://user.auth.xboxlive.com/user/authenticate', { Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${jetonMs}` }, RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT' })
  // XSTS explique ses refus dans le corps d'une réponse 401 : on la lit nous-mêmes.
  const xsts = await poster<Xbl & { XErr?: number }>('https://xsts.auth.xboxlive.com/xsts/authorize', { Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] }, RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT' })
  if (xsts.XErr) throw new ErreurJoueur(XERR[String(xsts.XErr)] ?? `Xbox Live refuse ce compte (code ${xsts.XErr}).`)
  let mc: { access_token: string; expires_in: number }
  try { mc = await poster('https://api.minecraftservices.com/authentication/login_with_xbox', { identityToken: `XBL3.0 x=${xsts.DisplayClaims.xui[0]!.uhs};${xsts.Token}` }) }
  catch (e) {
    if (e instanceof ErreurHttp && e.code === 403) throw new ErreurJoueur("Mojang n'a pas encore autorisé ce launcher. Préviens le staff (demande d'accès à l'API Minecraft).")
    if (e instanceof ErreurHttp && e.code === 429) throw new ErreurJoueur('Trop de connexions à la suite. Attends une minute puis réessaie.')
    throw e
  }
  try {
    const profil = await lire<ProfilMojang>('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: `Bearer ${mc.access_token}` } })
    return { jeton: mc.access_token, expire: Date.now() + mc.expires_in * 1000, profil }
  } catch (e) {
    if (e instanceof ErreurHttp && e.code === 404) throw new ErreurJoueur("Ce compte ne possède pas Minecraft Java. Achète le jeu, ou lance-le une fois avec le Game Pass, puis réessaie.")
    throw e
  }
}

/** Comme lireJson, mais laisse passer le 401 de XSTS, dont le corps contient la raison. */
const lireXbox: Requete = async (url, options) => {
  if (!url.startsWith('https://xsts.')) return lireJson(url, options)
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) })
  const corps = await r.json().catch(() => null)
  if (!r.ok && !corps?.XErr) throw new ErreurHttp(r.status, url)
  return corps
}

export class Auth {
  private msal: PublicClientApplication | null = null
  private compteMs: AccountInfo | null = null
  private session: { compte: Compte; expire: number; profil: Profil } | null = null
  private tentative = 0
  private abandonner: (() => void) | null = null

  constructor(private clientId: string, private fichier: string, private coffre: Coffre, private ouvrir: (url: string) => Promise<void>, private noter: (t: string) => void,
    private redirection = '', private fenetre: FenetreConnexion | null = null) {}

  get profil(): Profil | null { return this.session?.profil ?? null }

  private application(): PublicClientApplication {
    if (!/^[0-9a-f-]{36}$/i.test(this.clientId)) throw new ErreurJoueur("La connexion Microsoft n'est pas encore configurée (CLIENT_ID manquant). Préviens le staff.")
    const cachePlugin: ICachePlugin = {
      beforeCacheAccess: async c => {
        if (!existsSync(this.fichier) || !this.coffre.disponible()) return
        try { c.tokenCache.deserialize(this.coffre.dechiffrer(readFileSync(this.fichier))) }
        catch { this.noter('Session enregistrée illisible : nouvelle connexion nécessaire'); rmSync(this.fichier, { force: true }) }
      },
      // Sans chiffrement disponible, rien n'est écrit : le joueur se reconnecte à chaque fois.
      afterCacheAccess: async c => { if (c.cacheHasChanged && this.coffre.disponible()) writeFileSync(this.fichier, this.coffre.chiffrer(c.tokenCache.serialize())) }
    }
    return this.msal ??= new PublicClientApplication({
      auth: { clientId: this.clientId, authority: 'https://login.microsoftonline.com/consumers' }, cache: { cachePlugin },
      system: { loggerOptions: { logLevel: LogLevel.Error, piiLoggingEnabled: false, loggerCallback: (_n, m) => this.noter(`Microsoft : ${m}`) } }
    })
  }

  /** Reprend la session enregistrée. Renvoie null s'il n'y en a pas. */
  async reprendre(): Promise<Profil | null> {
    if (!existsSync(this.fichier) || !this.clientId) return null
    const app = this.application()
    this.compteMs = (await app.getTokenCache().getAllAccounts())[0] ?? null
    return this.compteMs ? this.rafraichir() : null
  }

  private async rafraichir(): Promise<Profil> {
    let jeton: string
    try { jeton = (await this.application().acquireTokenSilent({ account: this.compteMs!, scopes: PORTEE })).accessToken }
    catch (e) {
      if (estPanneReseau(e)) throw e
      this.noter(`Session Microsoft refusée : ${e instanceof Error ? e.message : e}`)
      await this.deconnecter()
      throw new ErreurJoueur('Ta session a expiré. Reconnecte-toi avec Microsoft.')
    }
    return this.ouvrirSession(jeton)
  }

  async connecter(): Promise<Profil> {
    const n = ++this.tentative
    const app = this.application()
    const ce = new AbortController()
    const annule = new Promise<never>((_, non) => { this.abandonner = () => { ce.abort(); non(new ErreurJoueur('Connexion annulée.')) } })
    const demande = this.redirection && this.fenetre ? this.parFenetre(app, this.redirection, this.fenetre, ce.signal) : app.acquireTokenInteractive({
      scopes: PORTEE, prompt: 'select_account', openBrowser: this.ouvrir,
      successTemplate: page('Tu es connecté.', 'Ferme cet onglet et retourne au launcher.'),
      errorTemplate: page('Connexion impossible', 'Retourne au launcher et réessaie.')
    })
    // Une réponse arrivée après l'annulation ne doit pas laisser de session derrière elle.
    demande.then(async r => { if (n !== this.tentative && r.account) await app.getTokenCache().removeAccount(r.account) }).catch(() => {})
    try {
      const r = await Promise.race([demande, annule])
      this.compteMs = r.account
      return await this.ouvrirSession(r.accessToken)
    } finally { this.abandonner = null }
  }

  /** Pour un CLIENT_ID dont l'adresse de retour n'est pas http://localhost. */
  private async parFenetre(app: PublicClientApplication, retour: string, ouvrir: FenetreConnexion, signal: AbortSignal): Promise<AuthenticationResult> {
    const crypto = new CryptoProvider(), { verifier, challenge } = await crypto.generatePkceCodes(), etat = crypto.createNewGuid()
    const url = await app.getAuthCodeUrl({ scopes: PORTEE, redirectUri: retour, prompt: 'select_account', codeChallenge: challenge, codeChallengeMethod: 'S256', state: etat })
    const code = lireRetour(await ouvrir(url, retour, signal), etat)
    return app.acquireTokenByCode({ scopes: PORTEE, redirectUri: retour, code, codeVerifier: verifier })
  }

  annuler(): void { if (this.abandonner) { this.tentative++; this.abandonner() } }

  private async ouvrirSession(jetonMs: string): Promise<Profil> {
    const { jeton, expire, profil } = await versMinecraft(jetonMs, lireXbox)
    const p: Profil = { pseudo: profil.name, uuid: profil.id, skin: await this.skinDe(profil), test: false }
    this.session = { compte: { pseudo: profil.name, uuid: profil.id, jeton, test: false }, expire, profil: p }
    this.noter(`Connecté : ${profil.name}`)
    return p
  }

  /** Le launcher y branche ses skins gardés sur le disque. */
  chercherSkin: (uuid: string, url: string, fin: boolean) => Promise<string | null> = async (_, url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
    return r.ok ? `data:image/png;base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}` : null
  }
  private async skinDe(p: ProfilMojang): Promise<string | null> {
    const s = p.skins?.find(x => x.state === 'ACTIVE')
    if (!s) return null
    try {
      const u = new URL(s.url)
      if (u.hostname !== 'textures.minecraft.net') return null
      u.protocol = 'https:'
      return await this.chercherSkin(p.id, u.href, s.variant === 'SLIM')
    } catch { return null } // La tête par défaut suffit.
  }

  connecterTest(pseudo: string): Profil {
    const uuid = uuidTest(pseudo), profil: Profil = { pseudo, uuid, skin: null, test: true }
    this.session = { compte: { pseudo, uuid, jeton: '0', test: true }, expire: Infinity, profil }
    return profil
  }

  /** Un compte dont le jeton tiendra au moins dix minutes, renouvelé si besoin. */
  async compte(): Promise<Compte> {
    if (!this.session) throw new ErreurJoueur('Connecte-toi avant de jouer.')
    if (this.session.expire - Date.now() < 600000) await this.rafraichir()
    return this.session.compte
  }

  /** Envoie le skin à Mojang avec la session de jeu. Le jeton ne part que chez Mojang. */
  async changerSkin(png: Buffer, fin: boolean, demander: typeof fetch = fetch): Promise<Profil> {
    const c = await this.compte()
    if (c.test) throw new ErreurJoueur('Un compte de test n\'a pas de skin chez Mojang.')
    const f = new FormData()
    f.set('variant', fin ? 'slim' : 'classic')
    f.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'skin.png')
    const r = await demander('https://api.minecraftservices.com/minecraft/profile/skins', { method: 'POST', headers: { Authorization: `Bearer ${c.jeton}` }, body: f, redirect: 'error', signal: AbortSignal.timeout(20000) })
    if (r.status === 429) throw new ErreurJoueur('Mojang demande de patienter un peu avant de changer encore de skin.')
    if (!r.ok) throw new ErreurJoueur(`Mojang a refusé ce skin (réponse ${r.status}). Réessaie plus tard.`)
    const s = this.session
    if (!s) throw new ErreurJoueur('Connecte-toi avant de changer de skin.')
    s.profil = { ...s.profil, skin: `data:image/png;base64,${png.toString('base64')}` }
    return s.profil
  }

  async deconnecter(): Promise<void> {
    this.session = null
    if (this.compteMs && this.msal) await this.msal.getTokenCache().removeAccount(this.compteMs).catch(() => {})
    this.compteMs = null
    this.msal = null
    rmSync(this.fichier, { force: true })
  }
}
