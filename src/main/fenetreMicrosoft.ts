import { BrowserWindow, session } from 'electron'
import { ErreurJoueur } from './services/reseau'

/**
 * Ouvre la page Microsoft dans une fenêtre à part et renvoie l'adresse de retour (qui contient le code).
 * La fenêtre n'a aucun accès au launcher, et sa session en mémoire disparaît avec elle.
 */
export function fenetreMicrosoft(parent: BrowserWindow | null, url: string, retour: string, signal: AbortSignal, cachee = false): Promise<string> {
  return new Promise((oui, non) => {
    const partition = session.fromPartition(`connexion-${Date.now()}`)
    partition.setPermissionRequestHandler((_w, _p, rep) => rep(false))
    const f = new BrowserWindow({
      width: 520, height: 680, parent: parent ?? undefined, autoHideMenuBar: true, backgroundColor: '#ffffff', title: 'Connexion Microsoft',
      webPreferences: { session: partition, contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false }
    })
    f.setContentProtection(cachee) // mode streamer : invisible en direct
    const w = f.webContents
    let fini = false
    const finir = (suite: () => void): void => { if (fini) return; fini = true; signal.removeEventListener('abort', annuler); suite(); if (!f.isDestroyed()) f.destroy() }
    const annuler = (): void => finir(() => non(new ErreurJoueur('Connexion annulée.')))
    const suivre = (e: { preventDefault(): void } | null, cible: string): void => {
      if (cible.split(/[?#]/)[0] === retour) { e?.preventDefault(); finir(() => oui(cible)) }
      else if (!cible.startsWith('https://')) e?.preventDefault()
    }
    w.on('will-redirect', e => { if (e.isMainFrame) suivre(e, e.url) })
    w.on('will-navigate', e => { if (e.isMainFrame) suivre(e, e.url) })
    // Le vrai site reste visible dans le titre : le joueur sait à qui il donne son mot de passe.
    w.on('page-title-updated', e => e.preventDefault())
    w.on('did-navigate', (_e, u) => { suivre(null, u); if (!fini) f.setTitle(`Connexion Microsoft · ${new URL(u).hostname}`) })
    w.setWindowOpenHandler(({ url: u }) => { if (u.startsWith('https://')) void w.loadURL(u); return { action: 'deny' } })
    w.on('did-fail-load', (_e, code, texte, _u, principal) => { if (principal && code !== -3) finir(() => non(new TypeError('fetch failed', { cause: new Error(texte) }))) })
    f.on('closed', annuler)
    if (signal.aborted) annuler()
    else { signal.addEventListener('abort', annuler); w.loadURL(url).catch(() => {}) }
  })
}