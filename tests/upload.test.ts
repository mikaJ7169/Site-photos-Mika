import { describe, expect, it } from 'vitest'
import { fileToBase64, formatBytes } from '../src/lib/upload'

describe('utilitaires upload', () => {
  it('convertit les fichiers binaires en Base64 sans altération', async () => {
    const bytes = Uint8Array.from([0, 1, 2, 127, 128, 255])
    const file = new File([bytes], 'photo.jpg', { type: 'image/jpeg' })
    const encoded = await fileToBase64(file)
    expect(encoded).toBe(btoa(String.fromCharCode(...bytes)))
  })

  it('formate les tailles en français', () => {
    expect(formatBytes(512)).toBe('512 o')
    expect(formatBytes(2048)).toBe('2.0 Kio')
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 Mio')
  })
})
