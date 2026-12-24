import { describe, expect, it } from 'vitest'
import { openJson, parseCookies, randomToken, sealJson, serializeCookie } from '../src/lib/security'

const secret = '0123456789abcdef0123456789abcdef'

describe('sécurité des sessions', () => {
  it('chiffre et déchiffre les sessions avec authentification AES-GCM', async () => {
    const value = { token: 'secret-token', login: 'mika', csrfToken: 'csrf' }
    const sealed = await sealJson(value, secret)
    expect(sealed).not.toContain('secret-token')
    expect(await openJson(sealed, secret)).toEqual(value)
    expect(await openJson(`${sealed.slice(0, -2)}xx`, secret)).toBeNull()
    expect(await openJson(sealed, 'fedcba9876543210fedcba9876543210')).toBeNull()
  })

  it('génère des tokens aléatoires et analyse les cookies', () => {
    expect(randomToken()).not.toBe(randomToken())
    expect(parseCookies('a=1; focal_session=abc123')).toEqual({ a: '1', focal_session: 'abc123' })
  })

  it('produit un cookie HttpOnly adapté au cross-site sécurisé', () => {
    const cookie = serializeCookie('focal_session', 'abc', { maxAge: 3600 })
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('SameSite=None')
    expect(serializeCookie('a', 'b', { maxAge: 10, sameSite: 'Lax', secure: false })).not.toContain('Secure')
  })
})
