import { useEffect, useRef } from 'react'

const L = 96, H = 150, CX = 48, HAUT = 22, COL = 75, BAS = 128
/** Demi-largeur du verre à la hauteur y. */
const verre = (y: number): number => { const d = Math.abs(y - COL) / (COL - HAUT); return 2 + 27 * Math.min(1, d * 1.35) ** 1.5 }

interface Props { part: number | null; voyant: 'rouge' | 'vert' | 'ambre'; anime: boolean; occupe: boolean }

/** Le sablier du jeu. Au repos il s'écoule et se retourne ; pendant une installation, son sable est la progression. */
export function Sablier({ part, voyant, anime, occupe }: Props): React.JSX.Element {
  const toile = useRef<HTMLCanvasElement>(null)
  const props = useRef({ part, voyant, occupe })
  props.current = { part, voyant, occupe }
  useEffect(() => {
    const c = toile.current!.getContext('2d')!
    let id = 0, dernier = 0, repos = 0, affiche = 0
    const px = (x: number, y: number, l: number, h: number, coul: string): void => { c.fillStyle = coul; c.fillRect(Math.round(x), Math.round(y), l, h) }
    const dessiner = (t: number): void => {
      if (anime) id = requestAnimationFrame(dessiner)
      if (anime && t - dernier < 50) return
      const dt = Math.min(0.2, (t - dernier) / 1000); dernier = t
      const p = props.current
      repos = (repos + dt / 60) % 1.03
      const cible = p.part ?? (anime ? Math.min(1, repos) : 0.4)
      affiche = anime && p.occupe ? affiche + (cible - affiche) * 0.2 : cible
      const tourne = !p.occupe && repos > 1 ? (repos - 1) / 0.03 : 0
      c.clearRect(0, 0, L, H)
      c.save()
      if (tourne) { c.translate(CX, COL); c.rotate(Math.PI * tourne); c.translate(-CX, -COL) }
      // Montants d'acier et plateaux rouillés
      for (const x of [9, 83]) { px(x, 18, 4, 114, '#2b2c30'); px(x, 18, 1, 114, '#5d6168'); for (let y = 26; y < 128; y += 17) px(x + 1, y, 2, 2, '#111215') }
      for (const y of [8, 132]) {
        px(3, y, 90, 10, '#3b241b'); px(3, y, 90, 2, '#7d4a33'); px(3, y + 8, 90, 2, '#1b100c')
        for (const x of [7, 25, 67, 85]) { px(x, y + 3, 4, 4, '#16110f'); px(x, y + 3, 2, 2, '#8c8f95') }
        for (let k = 0; k < 14; k++) px(5 + (k * 37 + y) % 84, y + 2 + (k * 5) % 6, 2, 1, k % 2 ? '#5e3524' : '#26160f')
      }
      // Sable
      const grain = (x: number, y: number): string => ['#8c1121', '#7a0e1c', '#a3182a', '#8c1121'][(x * 7 + y * 13) & 3]!
      const niveauHaut = HAUT + 4 + (COL - HAUT - 5) * affiche ** 0.75, niveauBas = BAS - (BAS - COL - 14) * affiche ** 0.8
      for (let y = Math.ceil(niveauHaut); y < COL; y++) { const l = verre(y) - 2; for (let x = Math.ceil(-l); x <= l; x++) { const creux = 5 * (1 - Math.abs(x) / Math.max(1, l)); if (y > niveauHaut + creux * (1 - affiche)) px(CX + x, y, 1, 1, grain(x + 99, y)) } }
      for (let y = COL + 6; y < BAS; y++) { const l = verre(y) - 2; for (let x = Math.ceil(-l); x <= l; x++) if (affiche > 0.005 && y > niveauBas + Math.abs(x) * 0.32 - 3) px(CX + x, y, 1, 1, grain(x + 40, y)) }
      if (affiche < 0.995 && !tourne) for (let y = COL; y < niveauBas - 2; y++) if (((y * 3 + Math.floor(t / 40)) % 5) || y % 2) px(CX + ((y + Math.floor(t / 60)) % 7 === 0 ? 1 : 0), y, 1, 1, '#c3202f')
      // Verre
      for (let y = HAUT; y <= BAS; y++) { const l = verre(y); px(CX - l, y, 1, 1, '#8b9098'); px(CX + l, y, 1, 1, '#5d6168'); if (y % 3 && l > 12) px(CX - l + 3, y, 1, 1, 'rgba(233,228,216,.28)') }
      c.restore()
      // Voyant du collier
      const coul = { rouge: '#ff2b3d', vert: '#7fd08a', ambre: '#f0a53a' }[p.voyant], allume = !anime || t % 2000 < 1300
      px(CX - 3, 10, 6, 6, '#0b0b0d'); px(CX - 2, 11, 4, 4, allume ? coul : '#33161a')
      if (allume) { c.globalAlpha = 0.16; px(CX - 6, 7, 12, 12, coul); c.globalAlpha = 1 }
    }
    dessiner(performance.now())
    return () => cancelAnimationFrame(id)
  }, [anime, ...(anime ? [] : [part, voyant])])
  return <canvas ref={toile} className="sablier" width={L} height={H} aria-hidden="true" />
}