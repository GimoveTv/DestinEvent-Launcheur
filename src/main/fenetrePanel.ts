import { join } from 'node:path'
import { session, shell, type BrowserWindow, type WebFrameMain } from 'electron'
import { fenetreSecondaire } from './fenetreSecondaire'
import { urlSure } from './services/reseau'
import type { SessionPanel } from './services/sessionPanel'

let ouverte: BrowserWindow | null = null

/**
 * Panel staff du site, dans sa propre fenêtre. Du launcher, il n'atteint que sa propre session, gardée chiffrée d'une ouverture à l'autre.
 * Le pseudo et le mot de passe sont vérifiés par le site ; le launcher ne les voit jamais.
 */
export function fenetrePanel(site: string, cachee: boolean, garde: SessionPanel): void {
  if (ouverte && !ouverte.isDestroyed()) { ouverte.setContentProtection(cachee); ouverte.show(); ouverte.focus(); return }
  const base = urlSure(`${site}/panel/`), partition = session.fromPartition(`panel-${Date.now()}`)
  partition.setPermissionRequestHandler((_w, _p, rep) => rep(false))
  partition.on('will-download', e => e.preventDefault())
  const { fenetre: f, page: w } = fenetreSecondaire({ titre: 'Panel staff', largeur: 1240, hauteur: 800, min: [760, 520], session: partition, fond: '#0c0710', preload: join(import.meta.dirname, '../preload/panel.cjs') })
  ouverte = f
  // Mode streamer : la fenêtre reste noire dans OBS et sur les partages d'écran.
  f.setContentProtection(cachee)
  const dedans = (u: string): boolean => u.startsWith(base)
  // Seule la page du panel, dans son cadre principal, touche à la session.
  const lui = (c: WebFrameMain | null): boolean => !!c && c === w.mainFrame && dedans(c.url)
  w.ipc.on('panel:lire', e => { e.returnValue = lui(e.senderFrame) ? garde.lire() : '' })
  w.ipc.on('panel:poser', (e, j: unknown) => { if (lui(e.senderFrame) && typeof j === 'string') garde.poser(j) })
  w.on('will-navigate', e => { if (!dedans(e.url)) e.preventDefault() })
  w.on('will-redirect', e => { if (!dedans(e.url)) e.preventDefault() })
  // Les liens des candidatures (chaînes Twitch…) s'ouvrent dans le navigateur.
  w.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' } })
  w.on('did-fail-load', (_e, code, _t, _u, principal) => {
    if (principal && code !== -3) void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="background:#0c0710;color:#fdf1f8;font:16px sans-serif;padding:40px">Le site ne répond pas. Fermez cette fenêtre et réessayez.'))
  })
  f.on('closed', () => { ouverte = null })
  w.loadURL(base).catch(() => {})
}
export const cacherPanel = (cachee: boolean): void => { if (ouverte && !ouverte.isDestroyed()) ouverte.setContentProtection(cachee) }
export const fermerPanel = (): void => { if (ouverte && !ouverte.isDestroyed()) ouverte.close() }
