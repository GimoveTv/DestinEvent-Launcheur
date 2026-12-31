import { app, BrowserWindow, WebContentsView, type Session, type WebContents } from 'electron'

const BARRE = 34
const PAGE = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#140a17;color:#e3d4df;font:13px/${BARRE}px "Segoe UI",sans-serif}
header{height:${BARRE}px;box-sizing:border-box;padding:0 150px 0 14px;border-bottom:1px solid #38273a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;-webkit-app-region:drag;user-select:none}
header::before{content:"";display:inline-block;width:2px;height:12px;margin-right:10px;vertical-align:-2px;background:#ff1fa2}</style><header id="t"></header>`

export interface Secondaire { fenetre: BrowserWindow; page: WebContents; titrer(t: string): void }

/**
 * Une fenêtre à la barre du launcher, sans menu ni bandeau Windows. La page distante vit dans sa propre vue, sous la barre :
 * elle ne peut ni la dessiner ni la recouvrir, et n'a aucun accès au launcher, sauf ce qu'un preload lui donne.
 */
export function fenetreSecondaire(o: { titre: string; largeur: number; hauteur: number; min?: [number, number]; parent?: BrowserWindow | null; session: Session; fond: string; preload?: string }): Secondaire {
  const sur = { contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false }
  const fenetre = new BrowserWindow({
    width: o.largeur, height: o.hauteur + BARRE, minWidth: o.min?.[0] ?? 420, minHeight: (o.min?.[1] ?? 480) + BARRE, title: o.titre, backgroundColor: '#140a17',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#140a17', symbolColor: '#bdaabb', height: BARRE - 1 }, webPreferences: sur, ...(o.parent ? { parent: o.parent } : {})
  })
  if (!app.isPackaged && process.env.DESTIN_INVISIBLE) fenetre.setPosition(-6000, 0) // essais automatiques
  fenetre.removeMenu()
  const vue = new WebContentsView({ webPreferences: { ...sur, session: o.session, ...(o.preload ? { preload: o.preload } : {}) } }), page = vue.webContents
  vue.setBackgroundColor(o.fond)
  fenetre.contentView.addChildView(vue)
  const poser = (): void => { const [l = 0, h = 0] = fenetre.getContentSize(); vue.setBounds({ x: 0, y: BARRE, width: l, height: Math.max(0, h - BARRE) }) }
  poser()
  fenetre.on('resize', poser)
  fenetre.on('focus', () => page.focus())
  // Fermer la fenêtre ne détruit pas la vue : sans cela, la page continuerait à vivre.
  fenetre.on('closed', () => { if (!page.isDestroyed()) page.close() })
  const barre = fenetre.webContents
  let titre = o.titre, prete = false
  const ecrire = (): void => { if (prete && !barre.isDestroyed()) void barre.executeJavaScript(`document.getElementById('t').textContent=${JSON.stringify(titre)}`).catch(() => {}) }
  barre.on('page-title-updated', e => e.preventDefault())
  barre.setWindowOpenHandler(() => ({ action: 'deny' }))
  barre.on('will-navigate', e => e.preventDefault())
  barre.on('did-finish-load', () => { prete = true; ecrire() })
  void barre.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE)).catch(() => {})
  return { fenetre, page, titrer(t) { titre = t; if (!fenetre.isDestroyed()) { fenetre.setTitle(t); ecrire() } } }
}
