import { describe, expect, it, vi } from 'vitest'
import { Communaute } from '../src/main/services/amis'

const U = '11111111-1111-1111-1111-111111111111', DEFI = 'a'.repeat(64)
const json = (o: unknown, status = 200): Response => new Response(status === 204 ? null : JSON.stringify(o), { status })

describe('amis et messages', () => {
  const creer = (repondre: (url: string, o: RequestInit) => Response, test = false): { c: Communaute; f: ReturnType<typeof vi.fn> } => {
    const f = vi.fn(async (url: string, o: RequestInit) => repondre(url, o))
    return { f, c: new Communaute({ site: 'https://site.test', mojang: 'https://mojang.test', essai: false, demander: f as unknown as typeof fetch, compte: async () => ({ pseudo: 'Alma', uuid: U.replaceAll('-', ''), jeton: 'JETON-SECRET', test }) }) }
  }
  const normal = (url: string): Response => url.endsWith('/debut') ? json({ defi: DEFI }) : url.includes('mojang') ? json(null, 204) : url.endsWith('/fin') ? json({ session: 's1' }) : json({ amis: [] })

  it('prouve le compte à Mojang sans jamais donner le jeton au site', async () => {
    const { c, f } = creer(normal)
    await c.amis(); await c.amis()
    expect(f.mock.calls.map(x => x[0])).toEqual(['https://site.test/api/connexion/debut', 'https://mojang.test/session/minecraft/join', 'https://site.test/api/connexion/fin', 'https://site.test/api/amis', 'https://site.test/api/amis'])
    expect(JSON.parse(f.mock.calls[1]![1].body)).toEqual({ accessToken: 'JETON-SECRET', selectedProfile: U.replaceAll('-', ''), serverId: DEFI.slice(0, 40) })
    for (const [url, o] of f.mock.calls) if (String(url).startsWith('https://site.test')) expect(JSON.stringify(o)).not.toContain('JETON-SECRET')
    expect(f.mock.calls[4]![1].headers['X-Destin-Session']).toBe('s1')
  })
  it('rouvre une session expirée, une seule fois', async () => {
    let refus = 0
    const { c } = creer(u => u.endsWith('/amis') && refus++ < 1 ? json({ erreur: 'Session expirée.' }, 401) : normal(u))
    await expect(c.amis()).resolves.toEqual({ amis: [] })
    const { c: d, f } = creer(u => u.endsWith('/amis') ? json({ erreur: 'Session expirée.' }, 401) : normal(u))
    await expect(d.amis()).rejects.toThrow('Session expirée.'); expect(f).toHaveBeenCalledTimes(8)
  })
  it('refuse une demande mal formée avant tout envoi', async () => {
    const { c, f } = creer(normal)
    await expect(c.ajouter('a b')).rejects.toThrow('pseudo'); await expect(c.agir('../staff', 'bloquer')).rejects.toThrow(); await expect(c.agir(U, 'effacer' as never)).rejects.toThrow()
    await expect(c.ecrire(U, '  ')).rejects.toThrow('vide'); await expect(c.ecrire(U, 'x'.repeat(501))).rejects.toThrow('500')
    expect(f).not.toHaveBeenCalled()
  })
  it("affiche la raison du site, et n'accepte pas un compte de test", async () => {
    const { c } = creer(u => u.includes('/messages/') ? json({ erreur: "On ne peut écrire qu'à ses amis." }, 403) : normal(u))
    await expect(c.ecrire(U, 'allo')).rejects.toThrow('ses amis')
    await expect(creer(normal, true).c.amis()).rejects.toThrow('Microsoft')
  })
})
