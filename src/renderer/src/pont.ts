import type { Resultat } from '../../commun/types'

/** Déballe une réponse du processus principal : la valeur, ou une erreur lisible par le joueur. */
export async function appeler<T>(p: Promise<Resultat<T>>): Promise<T> {
  const r = await p
  if (!r.ok) throw new Error(r.erreur)
  return r.valeur
}
export const message = (e: unknown): string => e instanceof Error ? e.message : String(e)