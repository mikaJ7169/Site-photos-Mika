import { afterEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from '../src/index'
import { sealJson } from '../src/lib/security'

const env: Env = {
  GITHUB_APP_CLIENT_ID: 'client-id',
  GITHUB_APP_CLIENT_SECRET: 'client-secret',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef',
  GITHUB_REPOSITORY: 'mikaJ7169/Site-photos-Mika',
  SITE_ORIGIN: 'https://mikaj7169.github.io',
}

const origin = 'https://mikaj7169.github.io'
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00])
const contentBase64 = btoa(String.fromCharCode(...jpeg))

afterEach(() => vi.unstubAllGlobals())

describe('Worker FOCAL', () => {
  it('expose la configuration et protège le CORS', async () => {
    const config = await worker.fetch(new Request('https://worker.example/api/config', { headers: { Origin: origin } }), env)
    expect(config.status).toBe(200)
    expect(config.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    expect(await config.json()).toMatchObject({ maxFiles: 8, repository: env.GITHUB_REPOSITORY })
    const preflight = await worker.fetch(new Request('https://worker.example/api/uploads', { method: 'OPTIONS', headers: { Origin: origin } }), env)
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('X-CSRF-Token')
  })

  it('démarre OAuth avec un état et un cookie HttpOnly', async () => {
    const response = await worker.fetch(new Request(`https://worker.example/auth/github/start?return_to=${encodeURIComponent(`${origin}/`)}`), env)
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toContain('https://github.com/login/oauth/authorize?')
    expect(response.headers.get('Set-Cookie')).toContain('HttpOnly')
    expect(response.headers.get('Set-Cookie')).toContain('SameSite=Lax')
  })

  it('refuse un upload sans session', async () => {
    const response = await worker.fetch(new Request('https://worker.example/api/uploads', { method: 'POST', headers: { Origin: origin } }), env)
    expect(response.status).toBe(401)
  })

  it('crée un commit, une branche et une PR avec une session CSRF valide', async () => {
    const sealed = await sealJson({ token: 'user-token', login: 'mika', csrfToken: 'csrf-token', expiresAt: Date.now() + 60_000 }, env.SESSION_SECRET)
    const calls: { url: string; method: string; body?: string }[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? init.body : undefined
      calls.push({ url, method, body })
      if (url.endsWith('/repos/mikaJ7169/Site-photos-Mika')) return Response.json({ default_branch: 'main', permissions: { push: true } })
      if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'base-sha' } })
      if (url.endsWith('/git/commits/base-sha')) return Response.json({ tree: { sha: 'base-tree' } })
      if (url.includes('/git/trees/base-tree?recursive=1')) return Response.json({ tree: [], truncated: false })
      if (url.endsWith('/git/blobs')) return Response.json({ sha: 'blob-sha' })
      if (url.endsWith('/git/trees') && method === 'POST') return Response.json({ sha: 'new-tree' })
      if (url.endsWith('/git/commits') && method === 'POST') return Response.json({ sha: 'new-commit' })
      if (url.endsWith('/git/refs')) return Response.json({ ref: 'refs/heads/focal/upload-test' })
      if (url.endsWith('/pulls')) return Response.json({ html_url: 'https://github.com/mikaJ7169/Site-photos-Mika/pull/99' })
      throw new Error(`Route inattendue: ${method} ${url}`)
    })
    const response = await worker.fetch(new Request('https://worker.example/api/uploads', {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: `focal_session=${sealed}`,
        'X-CSRF-Token': 'csrf-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: [{ name: 'photo.jpg', type: 'image/jpeg', size: jpeg.length, contentBase64 }] }),
    }), env)
    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ pullRequestUrl: 'https://github.com/mikaJ7169/Site-photos-Mika/pull/99' })
    expect(calls.some((call) => call.url.endsWith('/git/blobs') && call.body?.includes(contentBase64))).toBe(true)
    expect(calls.some((call) => call.url.endsWith('/git/refs') && call.body?.includes('new-commit'))).toBe(true)
    expect(calls.some((call) => call.url.endsWith('/pulls') && call.body?.includes('focal/upload-'))).toBe(true)
  })
})
