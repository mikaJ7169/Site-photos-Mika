import { describe, expect, it } from 'vitest'
import { normalizeBasePath } from '../src/lib/base-path'

describe('normalizeBasePath', () => {
  it('ajoute les slashes requis par les URLs GitHub Pages', () => {
    expect(normalizeBasePath('/Site-photos-Mika')).toBe('/Site-photos-Mika/')
    expect(normalizeBasePath('Site-photos-Mika')).toBe('/Site-photos-Mika/')
  })

  it('préserve les chemins déjà normalisés et la racine', () => {
    expect(normalizeBasePath('/Site-photos-Mika/')).toBe('/Site-photos-Mika/')
    expect(normalizeBasePath('/')).toBe('/')
    expect(normalizeBasePath('')).toBe('/')
  })
})
