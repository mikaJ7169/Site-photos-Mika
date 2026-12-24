import type { MediaManifest } from '../types'
import { assetUrl } from './assets'

export async function fetchManifest(signal?: AbortSignal): Promise<MediaManifest> {
  const response = await fetch(assetUrl('generated/manifest.json'), { signal })
  if (!response.ok) throw new Error(`Manifeste indisponible (HTTP ${response.status}).`)
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object') throw new Error('Le manifeste est invalide.')
  const manifest = value as Partial<MediaManifest>
  if (manifest.version !== 1 || manifest.site !== 'FOCAL' || !Array.isArray(manifest.media)) {
    throw new Error('La version du manifeste est incompatible.')
  }
  const valid = manifest.media.every((item) => item && typeof item.id === 'string' && typeof item.title === 'string' && (item.type === 'photo' || item.type === 'video') && item.derivatives && typeof item.derivatives.thumbnail === 'string')
  if (!valid) throw new Error('Une entrée du manifeste est incomplète.')
  return manifest as MediaManifest
}
