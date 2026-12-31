import { BrowserWindow, session, shell } from 'electron'
import { urlSure } from './services/reseau'

let ouverte: BrowserWindow | null = null

/**
 * Panel staff du site, dans sa propre fenêtre : aucun accès au launcher, et une session en mémoire qui disparaît à la fermeture.
 * Le pseudo et le mot de passe sont vérifiés par le site ; le launcher ne les voit jamais.
 */
export function fenetrePanel(site: string, cachee: boolean): void {
  if (ouverte && !ouverte.isDestroyed()) { ouverte.setContentProtection(cachee); ouverte.show(); ouverte.focus(); return }
  const base = urlSure(`${site}/panel/`), partition = session.fromPartition(`panel-${Date.now()}`)
  partition.setPermissionRequestHandler((_w, _p, rep) => rep(false))
  partition.on('will-download', e => e.preventDefault())
  const f = ouverte = new BrowserWindow({
    width: 1240, height: 800, minWidth: 760, minHeight: 520, autoHideMenuBar: true, backgroundColor: '#0b0a12', title: 'Panel staff',
    webPreferences: { session: partition, contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false }
  })
  // Mode streamer : la fenêtre reste noire dans OBS et sur les partages d'écran.
  f.setContentProtection(cachee)
  const w = f.webContents, dedans = (u: string): boolean => u.startsWith(base)
  w.on('will-navigate', e => { if (!dedans(e.url)) e.preventDefault() })
  w.on('will-redirect', e => { if (!dedans(e.url)) e.preventDefault() })
  // Les liens des candidatures (chaînes Twitch…) s'ouvrent dans le navigateur.
  w.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' } })
  w.on('did-fail-load', (_e, code, _t, _u, principal) => {
    if (principal && code !== -3) void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="background:#0b0a12;color:#edeae0;font:16px sans-serif;padding:40px">Le site ne répond pas. Fermez cette fenêtre et réessayez.'))
  })
  f.on('closed', () => { ouverte = null })
  w.loadURL(base).catch(() => {})
}
export const cacherPanel = (cachee: boolean): void => { if (ouverte && !ouverte.isDestroyed()) ouverte.setContentProtection(cachee) }
export const fermerPanel = (): void => { if (ouverte && !ouverte.isDestroyed()) ouverte.close() }
