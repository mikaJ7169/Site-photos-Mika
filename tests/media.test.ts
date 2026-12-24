import { describe, expect, it } from 'vitest'
import type { MediaItem, MediaFilters } from '../src/types'
import { emptyFilters } from '../src/types'
import { filterMedia, formatDate, formatDuration, placeOptionsOf, sortMedia } from '../src/lib/media'

function media(overrides: Partial<MediaItem> & Pick<MediaItem, 'id'>): MediaItem {
  return {
    id: overrides.id,
    title: overrides.id,
    description: null,
    type: 'photo',
    format: 'JPG',
    capturedAt: '2024-06-15T12:30:00',
    date: '2024-06-15',
    dateLabel: '2024-06-15',
    location: { city: 'Paris', region: 'Île-de-France', country: 'France', label: 'Paris, Île-de-France, France' },
    approximateGps: null,
    width: 1600,
    height: 1067,
    duration: null,
    orientation: 1,
    addedAt: '2024-06-20T10:00:00Z',
    technical: {},
    derivatives: { thumbnail: `${overrides.id}.webp`, sources: [] },
    originalUrl: null,
    ...overrides,
  }
}

const items = [
  media({ id: 'paris-photo', title: 'Lumière du matin' }),
  media({ id: 'paris-video', title: 'Seine', type: 'video', format: 'MOV', duration: 12 }),
  media({ id: 'tokyo-photo', title: 'Nuit à Tokyo', capturedAt: '2023-11-02T09:00:00', date: '2023-11-02', dateLabel: '2023-11-02', addedAt: '2024-01-01T00:00:00Z', location: { city: 'Tokyo', region: 'Tokyo', country: 'Japon', label: 'Tokyo, Tokyo, Japon' } }),
  media({ id: 'unknown', title: 'Archive', capturedAt: null, date: null, dateLabel: 'Date inconnue', addedAt: null, location: { city: null, region: null, country: null, label: 'Lieu inconnu' } }),
]

describe('filtres combinables', () => {
  it('combine type, année, mois, lieu et recherche instantanée', () => {
    const filters: MediaFilters = { ...emptyFilters, type: 'video', year: '2024', month: '2024-06', place: 'France', query: 'seine' }
    expect(filterMedia(items, filters).map((item) => item.id)).toEqual(['paris-video'])
  })

  it('combine un pays et une recherche sans tenir compte des accents', () => {
    const filters = { ...emptyFilters, place: 'Japon', query: 'nuit a tokyo' }
    expect(filterMedia(items, filters).map((item) => item.id)).toEqual(['tokyo-photo'])
  })

  it('isole les dates et lieux inconnus sans les inventer', () => {
    expect(filterMedia(items, { ...emptyFilters, year: 'unknown' }).map((item) => item.id)).toEqual(['unknown'])
    expect(filterMedia(items, { ...emptyFilters, place: 'unknown' }).map((item) => item.id)).toEqual(['unknown'])
  })
})

describe('tri et libellés', () => {
  it('trie les ajouts récents et place les dates inconnues à la fin', () => {
    expect(sortMedia(items, 'recent').map((item) => item.id)).toEqual(['paris-photo', 'paris-video', 'tokyo-photo', 'unknown'])
    expect(sortMedia(items, 'date-asc').at(-1)?.id).toBe('unknown')
  })

  it('propose des lieux hiérarchiques et formate les métadonnées', () => {
    expect(placeOptionsOf(items).some(([value]) => value === 'France')).toBe(true)
    expect(placeOptionsOf(items).some(([value]) => value === 'unknown')).toBe(true)
    expect(formatDate(items[0])).toBe('15 juin 2024')
    expect(formatDate(items[3])).toBe('Date inconnue')
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(null)).toBeNull()
  })
})
