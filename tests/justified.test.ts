import { describe, expect, it } from 'vitest'
import { computeJustifiedRows } from '../src/lib/justified'

const items = [
  { id: 'a', type: 'photo' as const, width: 1200, height: 800 },
  { id: 'b', type: 'photo' as const, width: 800, height: 1200 },
  { id: 'c', type: 'video' as const, width: 1920, height: 1080 },
  { id: 'd', type: 'photo' as const, width: null, height: null },
]

describe('computeJustifiedRows', () => {
  it('justifie les rangées à la largeur disponible', () => {
    const rows = computeJustifiedRows(items, 1200, 300, 16)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows.slice(0, -1)) {
      const width = row.reduce((sum, entry) => sum + entry.width, 0) + 16 * (row.length - 1)
      expect(width).toBeCloseTo(1200, 5)
    }
  })

  it('limite la densité des rangées sans recadrer les ratios', () => {
    const portraits = Array.from({ length: 8 }, (_, index) => ({ ...items[1], id: `portrait-${index}` }))
    const rows = computeJustifiedRows(portraits, 1400, 360, 22, 4)
    expect(rows.every((row) => row.length <= 4)).toBe(true)
    expect(rows[0][0].width / rows[0][0].height).toBeCloseTo(2 / 3, 5)
  })

  it('gère les dimensions absentes et les entrées vides', () => {
    expect(computeJustifiedRows([], 1200)).toEqual([])
    const rows = computeJustifiedRows([items[3]], 1200, 300, 16)
    expect(rows[0][0].width).toBeCloseTo(400, 5)
    expect(computeJustifiedRows(items, 0)).toEqual([])
  })
})
