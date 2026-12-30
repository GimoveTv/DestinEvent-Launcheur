// Dessine le pack de ressources « DestinEvent-Horreur » : boutons, curseurs et fond des menus, clic métallique.
// Les textures du vocal et les autres sons sont déjà dans le mod DestinEvent.
import { deflateRawSync, deflateSync, crc32 } from 'node:zlib'

function png(l, h, couleur) {
  const brut = Buffer.alloc((l * 4 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) brut.set(couleur(x, y), y * (l * 4 + 1) + 1 + x * 4)
  const bloc = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b }
  const tete = Buffer.alloc(13); tete.writeUInt32BE(l); tete.writeUInt32BE(h, 4); tete[8] = 8; tete[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', tete), bloc('IDAT', deflateSync(brut, { level: 9 })), bloc('IEND', Buffer.alloc(0))])
}

/** Zip sans date : le même contenu donne toujours la même empreinte, donc aucun téléchargement inutile. */
export function zip(fichiers) {
  const corps = [], table = []
  let pos = 0
  for (const [nom, d] of fichiers) {
    const n = Buffer.from(nom), c = deflateRawSync(d, { level: 9 }), t = Buffer.alloc(30)
    t.writeUInt32LE(0x04034b50); t.writeUInt16LE(20, 4); t.writeUInt16LE(0x800, 6); t.writeUInt16LE(8, 8); t.writeUInt16LE(0x21, 12)
    t.writeUInt32LE(crc32(d), 14); t.writeUInt32LE(c.length, 18); t.writeUInt32LE(d.length, 22); t.writeUInt16LE(n.length, 26)
    const e = Buffer.alloc(46); e.writeUInt32LE(0x02014b50); e.writeUInt16LE(20, 4); t.copy(e, 6, 4, 28); e.writeUInt32LE(pos, 42)
    corps.push(t, n, c); table.push(e, n); pos += 30 + n.length + c.length
  }
  const tab = Buffer.concat(table), fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50); fin.writeUInt16LE(fichiers.length, 8); fin.writeUInt16LE(fichiers.length, 10); fin.writeUInt32LE(tab.length, 12); fin.writeUInt32LE(pos, 16)
  return Buffer.concat([...corps, tab, fin])
}

const bruit = (x, y) => ((Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 24) / 255 - 0.5)
const teinte = (c, f, a = 255) => [c >> 16 & 255, c >> 8 & 255, c & 255].map(v => Math.max(0, Math.min(255, Math.round(v * (1 + f))))).concat(a)

/** Plaque de métal : arête claire en haut, ombre en bas, rivets aux coins. */
const plaque = (l, h, fond, bord, rivets) => png(l, h, (x, y) => {
  if (!x || !y || x === l - 1 || y === h - 1) return teinte(bord, 0)
  if (rivets && (x === 3 || x === l - 4) && (y === 4 || y === h - 5)) return teinte(0x9a9ea6, 0)
  return teinte(fond, bruit(x, y) * 0.22 + (y === 1 ? 0.5 : y >= h - 3 ? -0.4 : 0))
})
const tranches = (l, h, cote) => JSON.stringify({ gui: { scaling: { type: 'nine_slice', width: l, height: h, border: { left: cote, right: cote, top: 4, bottom: 4 } } } })

export function packHorreur() {
  const w = 'assets/minecraft/textures/gui/sprites/widget/', f = []
  const ajouter = (nom, l, h, cote, fond, bord, rivets) => f.push([`${w}${nom}.png`, plaque(l, h, fond, bord, rivets)], [`${w}${nom}.png.mcmeta`, Buffer.from(tranches(l, h, cote))])
  ajouter('button', 200, 20, 20, 0x2b2c30, 0x0b0a0d, true)
  ajouter('button_highlighted', 200, 20, 20, 0x5c1420, 0xe9e4d8, true)
  ajouter('button_disabled', 200, 20, 20, 0x17161a, 0x0b0a0d, true)
  ajouter('slider', 200, 20, 20, 0x17161a, 0x43454b, false)
  ajouter('slider_highlighted', 200, 20, 20, 0x17161a, 0xe9e4d8, false)
  ajouter('slider_handle', 8, 20, 3, 0x7d4a33, 0x0b0a0d, false)
  ajouter('slider_handle_highlighted', 8, 20, 3, 0xa3182a, 0xe9e4d8, false)
  f.push(['assets/minecraft/textures/gui/menu_background.png', png(16, 16, (x, y) => teinte(0x100e12, bruit(x, y) * 0.5, 205))])
  f.push(['assets/minecraft/sounds.json', Buffer.from(JSON.stringify({ 'ui.button.click': { replace: true, sounds: [{ name: 'destinevent:clavier', volume: 0.6 }] } }))])
  f.push(['pack.mcmeta', Buffer.from(JSON.stringify({ pack: { pack_format: 34, description: '§4DestinEvent §8- menus de Val-Cendre' } }))])
  f.push(['pack.png', png(64, 64, (x, y) => { const d = Math.abs(y - 32), l = 2 + d * 0.7; return Math.abs(x - 32) < l && d < 25 ? teinte(y > 38 || (y < 32 && d < 14) ? 0x8c1121 : 0x2b2c30, bruit(x, y) * 0.2) : d >= 25 && d < 29 && Math.abs(x - 32) < 22 ? teinte(0x7d4a33, 0) : teinte(0x0b0a0d, 0) })])
  return zip(f)
}