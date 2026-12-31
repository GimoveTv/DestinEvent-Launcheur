import { useEffect, useRef, useState } from 'react'
import type { Skin } from '../../../commun/types'
import { appeler } from '../pont'

/** Les plus vieux skins ont un chapeau entièrement opaque, que Minecraft n'affiche pas : on l'efface pour ne pas cacher la tête. */
export async function sansFauxChapeau(image: string): Promise<string> {
  const i = new Image()
  i.src = image
  await i.decode()
  if (i.naturalWidth !== 64 || i.naturalHeight !== 32) return image
  const c = document.createElement('canvas'), x = c.getContext('2d')
  if (!x) return image
  c.width = 64; c.height = 32
  x.drawImage(i, 0, 0)
  if (x.getImageData(32, 0, 32, 16).data.some((v, n) => n % 4 === 3 && v < 128)) return image
  x.clearRect(32, 0, 32, 16)
  return c.toDataURL()
}

/** Derniers skins reçus : une liste qui se redessine ne clignote pas. Le processus principal décide quand redemander. */
const vus = new Map<string, Skin>()
const nu = (uuid: string): string => uuid.replaceAll('-', '').toLowerCase()
const droit = async (s: Skin): Promise<Skin> => s.ancien ? { ...s, image: await sansFauxChapeau(s.image) } : s
/** Un joueur a changé de tenue pendant qu'on montrait sa copie : tous ses portraits à l'écran suivent. */
const abonnes = new Set<(uuid: string, s: Skin) => void>()
let branche = false
function brancher(): void {
  if (branche) return
  branche = true
  window.destin.ecouter('skin', ({ uuid, skin }) => void droit(skin).then(s => { vus.set(uuid, s); for (const f of abonnes) f(uuid, s) }).catch(() => {}))
}
export function useSkin(joueur: string, version?: string | null): Skin | null {
  const uuid = nu(joueur), [skin, setSkin] = useState(vus.get(uuid) ?? null)
  useEffect(() => {
    let vivant = true, essais = 0, h = 0
    const suivre = (u: string, s: Skin): void => { if (u === uuid) setSkin(s) }
    brancher(); abonnes.add(suivre)
    setSkin(vus.get(uuid) ?? null)
    const lire = (): void => void appeler(window.destin.skin(joueur)).then(s => s && droit(s)).catch(() => null).then(s => {
      if (s) vus.set(uuid, s)
      if (!vivant) return
      if (s) setSkin(s); else if (essais++ < 3) h = window.setTimeout(lire, 65000)
    })
    lire()
    return () => { vivant = false; clearTimeout(h); abonnes.delete(suivre) }
  }, [uuid, joueur, version])
  return skin
}

/** Tête vue de face, avec sa seconde couche. */
export function Frimousse({ uuid }: { uuid: string }): React.JSX.Element {
  const s = useSkin(uuid)
  return <i className={`frimousse ${s ? '' : 'neutre'}`} aria-hidden="true" style={s ? { backgroundImage: `url(${s.image}), url(${s.image})` } : undefined} />
}

interface Bloc { nom: string; l: number; h: number; p: number; x: number; y: number; u: number; v: number; u2: number; v2: number; miroir?: boolean }
/** Les six blocs du corps : taille, place (en pixels de skin, depuis le haut du personnage) et position des deux couches dans l'image. */
function blocs({ fin, ancien }: Pick<Skin, 'fin' | 'ancien'>): Bloc[] {
  const b = fin && !ancien ? 3 : 4
  return [
    { nom: 'crane', l: 8, h: 8, p: 8, x: 4, y: 0, u: 0, v: 0, u2: 32, v2: 0 },
    { nom: 'corps', l: 8, h: 12, p: 4, x: 4, y: 8, u: 16, v: 16, u2: 16, v2: 32 },
    { nom: 'bras-droit', l: b, h: 12, p: 4, x: 4 - b, y: 8, u: 40, v: 16, u2: 40, v2: 32 },
    { nom: 'bras-gauche', l: b, h: 12, p: 4, x: 12, y: 8, ...(ancien ? { u: 40, v: 16, miroir: true } : { u: 32, v: 48 }), u2: 48, v2: 48 },
    { nom: 'jambe-droite', l: 4, h: 12, p: 4, x: 4, y: 20, u: 0, v: 16, u2: 0, v2: 32 },
    { nom: 'jambe-gauche', l: 4, h: 12, p: 4, x: 8, y: 20, ...(ancien ? { u: 0, v: 16, miroir: true } : { u: 16, v: 48 }), u2: 0, v2: 48 }
  ]
}
const px = (n: number): string => `calc(var(--p) * ${n})`

function Boite({ b, image, couche }: { b: Bloc; image: string | null; couche: boolean }): React.JSX.Element {
  const u = couche ? b.u2 : b.u, v = couche ? b.v2 : b.v, { l, h, p } = b
  // Un ancien skin n'a qu'un bras et qu'une jambe : l'autre côté est son reflet, faces de côté échangées.
  const cotes = b.miroir ? [u + p + l, u] : [u, u + p + l]
  const faces: [string, number, number, number, number, string][] = [
    ['face', l, h, u + p, v + p, `translateZ(${px(p / 2)})`], ['arriere', l, h, u + 2 * p + l, v + p, `rotateY(180deg) translateZ(${px(p / 2)})`],
    ['droite', p, h, cotes[0]!, v + p, `rotateY(-90deg) translateZ(${px(l / 2)})`], ['gauche', p, h, cotes[1]!, v + p, `rotateY(90deg) translateZ(${px(l / 2)})`],
    ['dessus', l, p, u + p, v, `rotateX(90deg) translateZ(${px(h / 2)})`], ['dessous', l, p, u + p + l, v, `rotateX(-90deg) translateZ(${px(h / 2)})`]
  ]
  return <div className={couche ? 'boite couche' : 'boite'}>{faces.map(([nom, fl, fh, x, y, t]) => <i key={nom} className={nom} style={{
    width: px(fl), height: px(fh), left: px(-fl / 2), top: px(-fh / 2), transform: t + (b.miroir ? ' scaleX(-1)' : ''),
    ...(image ? { backgroundImage: `url(${image})`, backgroundPosition: `${px(-x)} ${px(-y)}` } : {})
  }} />)}</div>
}

/** Le personnage entier. Il tourne doucement ; on le fait pivoter à la souris ou avec les flèches. */
export function Personnage({ skin, anime, nom }: { skin: Skin | null; anime: boolean; nom: string }): React.JSX.Element {
  const socle = useRef<HTMLDivElement>(null)
  const vue = useRef({ x: -8, y: -28, tenu: false, repos: 0 })
  const poser = (): void => { if (socle.current) socle.current.style.transform = `rotateX(${vue.current.x.toFixed(1)}deg) rotateY(${vue.current.y.toFixed(1)}deg)` }
  const tourner = (dx: number, dy: number): void => { const o = vue.current; o.y += dx; o.x = Math.max(-35, Math.min(35, o.x + dy)); o.repos = performance.now() + 2500; poser() }
  useEffect(() => {
    poser()
    if (!anime) return
    let h = 0, avant = performance.now()
    const pas = (t: number): void => {
      const o = vue.current
      if (!o.tenu && t > o.repos) { o.y += Math.min(t - avant, 50) * 0.022; poser() }
      avant = t; h = requestAnimationFrame(pas)
    }
    h = requestAnimationFrame(pas)
    return () => cancelAnimationFrame(h)
  }, [anime])
  const forme = skin ?? { fin: false, ancien: false }
  return (
    <div className={`personnage ${skin ? '' : 'neutre'}`} role="img" tabIndex={0} aria-label={`Skin de ${nom}. Les flèches le font tourner.`}
      onPointerDown={e => { vue.current.tenu = true; e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => { if (vue.current.tenu) tourner(e.movementX * 0.6, -e.movementY * 0.35) }}
      onLostPointerCapture={() => { vue.current.tenu = false }}
      onKeyDown={e => { const d = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key]; if (d) { e.preventDefault(); tourner(d[0]!, d[1]!) } }}>
      <div className="socle" ref={socle}>
        {blocs(forme).map(b => <div key={b.nom} className={`bloc ${b.nom}`} style={{ left: px(b.x + b.l / 2), top: px(b.y + b.h / 2) }}>
          <Boite b={b} image={skin?.image ?? null} couche={false} />
          {skin && (b.nom === 'crane' || !skin.ancien) && <Boite b={b} image={skin.image} couche />}
        </div>)}
      </div>
    </div>
  )
}
