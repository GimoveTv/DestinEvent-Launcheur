// Dessine build/icon.png (512 px) : le sablier de Val-Cendre, en pixels.  Usage : node scripts/icone.mjs
import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const N = 32, Z = 16, g = Array.from({ length: N }, () => Array(N).fill(null))
const pt = (x, y, c) => { if (x >= 0 && y >= 0 && x < N && y < N) g[y][x] = c }
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!((x < 2 || x > 29) && (y < 2 || y > 29)) || (x + y > 1 && x + 31 - y > 1 && 31 - x + y > 1 && 62 - x - y > 1)) pt(x, y, (x * 7 + y * 13) % 5 ? 0x100e12 : 0x17151a)
for (const y of [4, 25]) for (let x = 6; x < 26; x++) for (let k = 0; k < 3; k++) pt(x, y + k, k === 0 ? 0xa3653f : (x * 3 + k) % 4 ? 0x7d4a33 : 0x5e3524)
for (const x of [7, 24]) for (let y = 7; y < 25; y++) pt(x, y, x === 7 ? 0x8c8f95 : 0x5d6168)
for (let y = 7; y < 25; y++) {
  const d = Math.min(8, Math.abs(y - 15.5) + 0.5), l = Math.max(1, Math.round(d * 0.85))
  for (let x = 16 - l; x < 16 + l; x++) if (y > 19 - (8 - Math.abs(x - 15.5)) * 0.1 || (y > 10 && y < 16) || (x === 15 && y >= 15)) pt(x, y, (x + y) % 3 ? 0xc3202f : 0x8c1121)
  pt(15 - l, y, 0xe9e4d8); pt(16 + l, y, 0xb9b4a8)
}
const L = N * Z, brut = Buffer.alloc((L * 4 + 1) * L)
for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) { const c = g[y / Z | 0][x / Z | 0]; if (c !== null) brut.set([c >> 16, c >> 8 & 255, c & 255, 255], y * (L * 4 + 1) + 1 + x * 4) }
const bloc = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b }
const tete = Buffer.alloc(13); tete.writeUInt32BE(L); tete.writeUInt32BE(L, 4); tete[8] = 8; tete[9] = 6
writeFileSync(new URL('../build/icon.png', import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', tete), bloc('IDAT', deflateSync(brut, { level: 9 })), bloc('IEND', Buffer.alloc(0))]))