export const uploadWorkerUrl = (import.meta.env.VITE_UPLOAD_WORKER_URL || '').replace(/\/+$/, '')
export const githubRepositoryUrl = import.meta.env.VITE_GITHUB_REPOSITORY_URL || 'https://github.com/mikaJ7169/Site-photos-Mika'
export const githubNativeUploadUrl = `${githubRepositoryUrl}/upload/main/media/originals`

export interface UploadConfig {
  maxFileBytes: number
  maxBatchBytes: number
  maxFiles: number
  repository: string
}

export interface UploadSession {
  authenticated: boolean
  login?: string
  csrfToken?: string
  expiresAt?: number
}

export async function fetchUploadConfig(signal?: AbortSignal): Promise<UploadConfig | null> {
  if (!uploadWorkerUrl) return null
  const response = await fetch(`${uploadWorkerUrl}/api/config`, { signal })
  if (!response.ok) throw new Error(`Configuration d’upload indisponible (HTTP ${response.status}).`)
  return await response.json() as UploadConfig
}

export async function fetchUploadSession(signal?: AbortSignal): Promise<UploadSession | null> {
  if (!uploadWorkerUrl) return null
  const response = await fetch(`${uploadWorkerUrl}/api/session`, { credentials: 'include', signal })
  if (response.status === 401) return { authenticated: false }
  if (!response.ok) throw new Error(`Session GitHub indisponible (HTTP ${response.status}).`)
  return await response.json() as UploadSession
}

export async function fileToBase64(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 32_768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32_768))
  }
  return btoa(binary)
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Kio`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mio`
}
