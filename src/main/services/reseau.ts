/** Une erreur dont le texte est destiné au joueur. */
export class ErreurJoueur extends Error {}

const LOCAL = /^(localhost|127\.0\.0\.1)$/
/** N'accepte que HTTPS (HTTP seulement vers ce PC). Les adresses http d'un site connu sont relevées en https. */
export function urlSure(brute: string, base?: string): string {
  const u = new URL(brute, base)
  if (u.protocol === 'http:' && !LOCAL.test(u.hostname)) u.protocol = 'https:'
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && LOCAL.test(u.hostname))) throw new ErreurJoueur(`Adresse refusée : ${brute}`)
  return u.href
}

export class ErreurHttp extends Error { constructor(readonly code: number, url: string) { super(`Réponse ${code} de ${new URL(url).host}`) } }

export async function lireJson<T>(url: string, options: RequestInit = {}, delai = 15000): Promise<T> {
  const signaux = [AbortSignal.timeout(delai), ...(options.signal ? [options.signal] : [])]
  const r = await fetch(urlSure(url), { ...options, signal: AbortSignal.any(signaux) })
  if (!r.ok) throw new ErreurHttp(r.status, url)
  return await r.json() as T
}

/** Le site est injoignable ou en panne : on peut se servir d'une copie. */
export class ErreurPanne extends ErreurJoueur {}
export const estPanneSite = (e: unknown): boolean => e instanceof ErreurPanne || e instanceof SyntaxError || (e instanceof ErreurHttp && e.code >= 500) || estPanneReseau(e)

export const estPanneReseau = (e: unknown): boolean =>
  e instanceof Error && (e instanceof TypeError || e.name === 'TimeoutError' || /fetch failed|ENOTFOUND|ECONN|EAI_AGAIN|ETIMEDOUT|network|endpoints_resolution/i.test(e.message))