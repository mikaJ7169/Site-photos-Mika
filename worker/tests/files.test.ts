import { describe, expect, it } from 'vitest'
import { mediaPathFor, sanitizeFilename, UploadValidationError, validateUploadBatch, validateUploadFile } from '../src/lib/files'

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00, 0x01])
const contentBase64 = btoa(String.fromCharCode(...jpeg))

describe('validation des uploads', () => {
  it('nettoie les noms et bloque la traversal', () => {
    expect(sanitizeFilename('../../photo été.jpg')).toBe('photo-ete.jpg')
    expect(sanitizeFilename('..\\video finale.mov')).toBe('video-finale.mov')
    expect(() => sanitizeFilename('..')).toThrow(UploadValidationError)
  })

  it('vérifie la taille, le Base64 et la signature JPEG', () => {
    const valid = validateUploadFile({ name: 'photo.jpg', type: 'image/jpeg', size: jpeg.length, contentBase64 }, 1000)
    expect(valid.bytes).toEqual(jpeg)
    expect(() => validateUploadFile({ name: 'photo.jpg', type: 'image/jpeg', size: 4, contentBase64 }, 1000)).toThrow(/taille déclarée/)
    expect(() => validateUploadFile({ name: 'photo.png', type: 'image/png', size: jpeg.length, contentBase64 }, 1000)).toThrow(/ne correspond pas/)
    expect(() => validateUploadFile({ name: 'photo.jpg', type: 'image/jpeg', size: jpeg.length, contentBase64 }, 4)).toThrow(/taille maximale/)
  })

  it('limite le nombre et le poids des lots', () => {
    const input = { name: 'photo.jpg', type: 'image/jpeg', size: jpeg.length, contentBase64 }
    expect(validateUploadBatch([input], 1000, 1000)).toHaveLength(1)
    expect(() => validateUploadBatch([], 1000, 1000)).toThrow(/entre 1 et 8/)
    expect(() => validateUploadBatch([input], 1000, 4)).toThrow(/lot dépasse/)
  })

  it('évite d’écraser un original existant', () => {
    const existing = new Set(['media/originals/photo.jpg'])
    expect(mediaPathFor('photo.jpg', existing, 'abc123')).toBe('media/originals/photo-abc123.jpg')
    expect(mediaPathFor('photo.jpg', new Set(), 'abc123')).toBe('media/originals/photo.jpg')
    expect(mediaPathFor('photo.jpg', new Set(), 'abc123', true)).toBe('media/originals/photo-abc123.jpg')
  })
})
