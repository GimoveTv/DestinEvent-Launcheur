import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { SessionPanel } from '../src/main/services/sessionPanel'

const d = mkdtempSync(join(tmpdir(), 'destin-panel-')), f = join(d, 'panel.bin'), J = 'ab'.repeat(32)
const coffre = (ok = true) => ({ disponible: () => ok, chiffrer: (t: string) => Buffer.from(Buffer.from(t).toString('base64')), dechiffrer: (b: Buffer) => Buffer.from(b.toString(), 'base64').toString() })
afterAll(() => rmSync(d, { recursive: true, force: true }))

describe('session du panel staff', () => {
  it('revient après une fermeture, chiffrée, et seulement pour le même site', () => {
    new SessionPanel(f, 'https://a.fr', coffre()).poser(J)
    expect(readFileSync(f, 'utf8')).not.toContain(J)
    expect(new SessionPanel(f, 'https://a.fr', coffre()).lire()).toBe(J)
    expect(new SessionPanel(f, 'https://b.fr', coffre()).lire()).toBe('')
  })
  it('refuse ce qui n\'est pas un jeton, et s\'efface à la déconnexion', () => {
    const s = new SessionPanel(f, 'https://a.fr', coffre())
    s.poser('<script>'); expect(s.lire()).toBe(J)
    s.poser(''); expect(s.lire()).toBe(''); expect(existsSync(f)).toBe(false)
  })
  it('sans chiffrement, rien n\'est écrit', () => { const s = new SessionPanel(f, 'https://a.fr', coffre(false)); s.poser(J); expect(s.lire()).toBe(J); expect(existsSync(f)).toBe(false) })
})
