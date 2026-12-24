export function base64UrlEncode(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
}

export function base64UrlDecode(value: string) {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

export function randomToken(byteLength = 32) {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(byteLength)))
}

async function encryptionKey(secret: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

export async function sealJson(value: unknown, secret: string) {
  if (secret.length < 32) throw new Error('SESSION_SECRET doit contenir au moins 32 caractères.')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await encryptionKey(secret)
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)))
  const combined = new Uint8Array(iv.length + encrypted.byteLength)
  combined.set(iv)
  combined.set(new Uint8Array(encrypted), iv.length)
  return base64UrlEncode(combined)
}

export async function openJson<T>(sealed: string, secret: string): Promise<T | null> {
  try {
    const combined = base64UrlDecode(sealed)
    if (combined.length < 29) return null
    const key = await encryptionKey(secret)
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: combined.subarray(0, 12) }, key, combined.subarray(12))
    return JSON.parse(new TextDecoder().decode(decrypted)) as T
  } catch {
    return null
  }
}

export function parseCookies(header: string | null) {
  const cookies: Record<string, string> = {}
  for (const part of header?.split(';') ?? []) {
    const separator = part.indexOf('=')
    if (separator < 0) continue
    const name = part.slice(0, separator).trim()
    const value = part.slice(separator + 1).trim()
    if (name) cookies[name] = value
  }
  return cookies
}

interface CookieOptions {
  maxAge: number
  sameSite?: 'Lax' | 'None'
  secure?: boolean
}

export function serializeCookie(name: string, value: string, options: CookieOptions) {
  return [
    `${name}=${value}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${options.maxAge}`,
    `SameSite=${options.sameSite ?? 'None'}`,
    options.secure === false ? null : 'Secure',
  ].filter(Boolean).join('; ')
}
