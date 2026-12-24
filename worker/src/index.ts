import { UploadValidationError, validateUploadBatch, MAX_FILES_PER_BATCH, type UploadFileInput } from './lib/files'
import { assertRepositoryAccess, createMediaPullRequest, exchangeCodeForToken, GitHubError, githubIdentity } from './lib/github'
import { openJson, parseCookies, randomToken, sealJson, serializeCookie } from './lib/security'

export interface Env {
  GITHUB_APP_CLIENT_ID: string
  GITHUB_APP_CLIENT_SECRET: string
  SESSION_SECRET: string
  GITHUB_REPOSITORY: string
  SITE_ORIGIN: string
  MAX_FILE_BYTES?: string
  MAX_BATCH_BYTES?: string
  COOKIE_SAME_SITE?: string
  COOKIE_SECURE?: string
}

interface Session {
  token: string
  login: string
  csrfToken: string
  expiresAt: number
}

interface OAuthState {
  state: string
  returnTo: string
}

const sessionCookie = 'focal_session'
const oauthCookie = 'focal_oauth'
const sessionDurationSeconds = 8 * 60 * 60

function siteOrigin(env: Env) {
  return env.SITE_ORIGIN.replace(/\/+$/, '')
}

function maximumBytes(env: Env) {
  const file = Number(env.MAX_FILE_BYTES)
  const batch = Number(env.MAX_BATCH_BYTES)
  return {
    file: Number.isFinite(file) && file > 0 ? file : 20 * 1024 * 1024,
    batch: Number.isFinite(batch) && batch > 0 ? batch : 70 * 1024 * 1024,
  }
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin')
  if (!origin || origin !== siteOrigin(env)) return { Vary: 'Origin' }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    Vary: 'Origin',
  }
}

function json(request: Request, env: Env, value: unknown, status = 200, headers: HeadersInit = {}) {
  const responseHeaders = new Headers(corsHeaders(request, env))
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8')
  responseHeaders.set('Cache-Control', 'no-store')
  responseHeaders.set('X-Content-Type-Options', 'nosniff')
  new Headers(headers).forEach((headerValue, key) => responseHeaders.set(key, headerValue))
  return new Response(JSON.stringify(value), { status, headers: responseHeaders })
}

function cookieOptions(env: Env, maxAge: number, sameSite: 'Lax' | 'None' = 'None') {
  return { maxAge, sameSite, secure: env.COOKIE_SECURE !== 'false' }
}

async function readSession(request: Request, env: Env): Promise<Session | null> {
  const sealed = parseCookies(request.headers.get('Cookie'))[sessionCookie]
  if (!sealed) return null
  const session = await openJson<Session>(sealed, env.SESSION_SECRET)
  if (!session?.token || !session.csrfToken || !session.login || session.expiresAt <= Date.now()) return null
  return session
}

function safeReturnTo(value: string | null, env: Env) {
  try {
    const url = new URL(value ?? `${siteOrigin(env)}/`)
    return url.origin === siteOrigin(env) ? url.href : `${siteOrigin(env)}/`
  } catch {
    return `${siteOrigin(env)}/`
  }
}

function withUploadStatus(returnTo: string, status: 'success' | 'error') {
  const url = new URL(returnTo)
  url.searchParams.set('upload', status)
  url.hash = 'studio'
  return url.href
}

function configurationMissing(env: Env) {
  return !env.GITHUB_APP_CLIENT_ID || !env.GITHUB_APP_CLIENT_SECRET || !env.SESSION_SECRET || !env.GITHUB_REPOSITORY || !env.SITE_ORIGIN
}

async function startOAuth(request: Request, env: Env) {
  if (configurationMissing(env)) return json(request, env, { error: 'Le service OAuth n’est pas configuré.' }, 500)
  const url = new URL(request.url)
  const state = randomToken(24)
  const returnTo = safeReturnTo(url.searchParams.get('return_to'), env)
  const sealed = await sealJson({ state, returnTo } satisfies OAuthState, env.SESSION_SECRET)
  const redirectUri = `${url.origin}/auth/github/callback`
  const authorization = new URL('https://github.com/login/oauth/authorize')
  authorization.searchParams.set('client_id', env.GITHUB_APP_CLIENT_ID)
  authorization.searchParams.set('redirect_uri', redirectUri)
  authorization.searchParams.set('state', state)
  authorization.searchParams.set('allow_signup', 'false')
  return new Response(null, {
    status: 302,
    headers: {
      Location: authorization.href,
      'Set-Cookie': serializeCookie(oauthCookie, sealed, cookieOptions(env, 600, 'Lax')),
      'Cache-Control': 'no-store',
    },
  })
}

async function oauthCallback(request: Request, env: Env) {
  const url = new URL(request.url)
  const sealed = parseCookies(request.headers.get('Cookie'))[oauthCookie]
  const payload = sealed ? await openJson<OAuthState>(sealed, env.SESSION_SECRET) : null
  const returnTo = payload ? safeReturnTo(payload.returnTo, env) : `${siteOrigin(env)}/`
  const clearOAuth = serializeCookie(oauthCookie, '', cookieOptions(env, 0, 'Lax'))
  if (!payload || !url.searchParams.get('state') || url.searchParams.get('state') !== payload.state) {
    return new Response('État OAuth invalide.', { status: 400, headers: { 'Set-Cookie': clearOAuth } })
  }
  const code = url.searchParams.get('code')
  if (!code) return new Response('Code OAuth absent.', { status: 400, headers: { 'Set-Cookie': clearOAuth } })
  try {
    const redirectUri = `${url.origin}/auth/github/callback`
    const token = await exchangeCodeForToken(code, redirectUri, env)
    const login = await githubIdentity(token)
    await assertRepositoryAccess(token, env.GITHUB_REPOSITORY)
    const session: Session = { token, login, csrfToken: randomToken(24), expiresAt: Date.now() + sessionDurationSeconds * 1000 }
    const sealedSession = await sealJson(session, env.SESSION_SECRET)
    const headers = new Headers({ Location: withUploadStatus(returnTo, 'success'), 'Cache-Control': 'no-store' })
    headers.append('Set-Cookie', serializeCookie(sessionCookie, sealedSession, cookieOptions(env, sessionDurationSeconds)))
    headers.append('Set-Cookie', clearOAuth)
    return new Response(null, { status: 302, headers })
  } catch (error) {
    console.error('OAuth GitHub refusé:', error instanceof Error ? error.message : 'erreur inconnue')
    return new Response(null, {
      status: 302,
      headers: { Location: withUploadStatus(returnTo, 'error'), 'Set-Cookie': clearOAuth, 'Cache-Control': 'no-store' },
    })
  }
}

async function upload(request: Request, env: Env) {
  const session = await readSession(request, env)
  if (!session) return json(request, env, { error: 'Connectez-vous à GitHub pour continuer.' }, 401)
  if (request.headers.get('X-CSRF-Token') !== session.csrfToken) return json(request, env, { error: 'Jeton CSRF invalide.' }, 403)
  const limits = maximumBytes(env)
  const contentLength = Number(request.headers.get('Content-Length'))
  if (Number.isFinite(contentLength) && contentLength > limits.batch * 1.5 + 100_000) return json(request, env, { error: 'Lot trop volumineux.' }, 413)
  let inputs: UploadFileInput[]
  try {
    const body = await request.json() as { files?: UploadFileInput[] }
    inputs = body.files ?? []
  } catch {
    return json(request, env, { error: 'Corps JSON invalide.' }, 400)
  }
  const files = validateUploadBatch(inputs, limits.file, limits.batch)
  const result = await createMediaPullRequest(session.token, env.GITHUB_REPOSITORY, files)
  return json(request, env, result, 201)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    try {
      if (request.method === 'OPTIONS') {
        const origin = request.headers.get('Origin')
        if (origin !== siteOrigin(env)) return new Response(null, { status: 403 })
        const headers = new Headers(corsHeaders(request, env))
        headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        headers.set('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token')
        headers.set('Access-Control-Max-Age', '600')
        return new Response(null, { status: 204, headers })
      }
      if (request.method === 'GET' && path === '/api/health') return json(request, env, { ok: true })
      if (request.method === 'GET' && path === '/api/config') {
        const limits = maximumBytes(env)
        return json(request, env, { maxFileBytes: limits.file, maxBatchBytes: limits.batch, maxFiles: MAX_FILES_PER_BATCH, repository: env.GITHUB_REPOSITORY })
      }
      if (request.method === 'GET' && path === '/auth/github/start') return await startOAuth(request, env)
      if (request.method === 'GET' && path === '/auth/github/callback') return await oauthCallback(request, env)
      if (request.method === 'GET' && path === '/api/session') {
        const session = await readSession(request, env)
        if (!session) return json(request, env, { authenticated: false }, 401)
        return json(request, env, { authenticated: true, login: session.login, csrfToken: session.csrfToken, expiresAt: session.expiresAt })
      }
      if (request.method === 'POST' && path === '/api/logout') {
        const session = await readSession(request, env)
        if (!session || request.headers.get('X-CSRF-Token') !== session.csrfToken) return json(request, env, { error: 'Session ou jeton CSRF invalide.' }, 403)
        return json(request, env, { ok: true }, 200, { 'Set-Cookie': serializeCookie(sessionCookie, '', cookieOptions(env, 0)) })
      }
      if (request.method === 'POST' && path === '/api/uploads') return await upload(request, env)
      return json(request, env, { error: 'Route introuvable.' }, 404)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur interne.'
      console.error('FOCAL Worker:', message)
      if (error instanceof UploadValidationError) return json(request, env, { error: message }, error.status)
      if (error instanceof GitHubError) return json(request, env, { error: message }, error.status >= 500 ? 502 : error.status)
      return json(request, env, { error: 'Erreur interne du service d’ajout.' }, 500)
    }
  },
}
