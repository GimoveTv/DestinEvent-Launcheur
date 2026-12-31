/** Efface les jetons de session, pour que le joueur puisse coller ses logs sans risque. */
export const masquer = (t: string): string => t
  .replace(/eyJ[\w-]{10,}\.[\w-]+(\.[\w-]+)?/g, '<jeton masqué>')
  .replace(/(--accessToken[ ,=]+)\S+/g, '$1<jeton masqué>')
  .replace(/((?:access_?token|refresh_?token|id_?token|identityToken|client_?secret|api_?key|x-destin-(?:session|cle))["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1<jeton masqué>')
  .replace(/((?:password|passwd|mot[ _]?de[ _]?passe|mdp)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1<masqué>')
  .replace(/\b(Bearer|Bot)\s+[\w.~+/-]{20,}=*/g, '$1 <jeton masqué>')
  .replace(/\b[MNO][\w-]{22,28}\.[\w-]{6,7}\.[\w-]{27,}/g, '<jeton masqué>')
  .replace(/\bgh[pousr]_\w{20,}/g, '<jeton masqué>')
  .replace(/([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\s"]+/gi, '$1<joueur>')
  .replace(/(\/(?:home|Users)\/)[^/\s"]+/g, '$1<joueur>')

const sansAdresses = (t: string): string => t
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi, '<adresse masquée>')
  .replace(/\b(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '<IP masquée>')

/** Pour le staff : ni jeton, ni IP, ni adresse, ni discussion du jeu. Garde la fin, la plus utile. */
export const pourLeStaff = (lignes: string[], max = 190_000): string => {
  const t = sansAdresses(masquer(lignes.filter(l => !l.includes('[CHAT]')).join('\n')))
  return t.length > max ? t.slice(t.indexOf('\n', t.length - max) + 1) : t
}

/** Mode streamer : en plus, aucun chemin de ce PC. */
export const pourLeDirect = (t: string): string => sansAdresses(masquer(t))
  .replace(/[A-Za-z]:[\\/][^\s"'|<>]*(?:<joueur>[^\s"'|<>]*)?/g, '<chemin masqué>')