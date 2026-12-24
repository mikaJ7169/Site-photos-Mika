import type { MediaFilters, MediaItem, SortMode } from '../types'

export const unknownDate = 'Date inconnue'
export const unknownPlace = 'Lieu inconnu'

export function editorialTitle(item: MediaItem) {
  const title = item.title.trim()
  const automaticName = /^[\d\s_-]+$/.test(title) || /^(?:img|dsc|pxl)[-_ ]?\d+$/i.test(title)
  if (!title || automaticName) return item.type === 'photo' ? 'Sans titre' : 'Vidéo sans titre'
  return title
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

function compareNullableDesc(a: string | null, b: string | null) {
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  return b.localeCompare(a)
}

export function filterMedia(media: MediaItem[], filters: MediaFilters) {
  const query = normalize(filters.query)
  return media.filter((item) => {
    if (filters.type !== 'all' && item.type !== filters.type) return false
    const year = item.date?.slice(0, 4) ?? 'unknown'
    const month = item.date?.slice(0, 7) ?? 'unknown'
    if (filters.year !== 'all' && year !== filters.year) return false
    if (filters.month !== 'all' && month !== filters.month) return false
    if (filters.place !== 'all') {
      if (filters.place === 'unknown' && item.location.label !== unknownPlace) return false
      if (filters.place !== 'unknown' && ![item.location.label, item.location.country, item.location.region, item.location.city].includes(filters.place)) return false
    }
    if (query) {
      const searchable = normalize([
        item.title,
        item.description,
        item.dateLabel,
        item.location.label,
        item.location.city,
        item.location.region,
        item.location.country,
        item.format,
        item.type === 'photo' ? 'photographie photo' : 'vidéo film',
      ].filter(Boolean).join(' '))
      if (!searchable.includes(query)) return false
    }
    return true
  })
}

export function sortMedia(media: MediaItem[], sort: SortMode) {
  return [...media].sort((a, b) => {
    if (sort === 'recent') return compareNullableDesc(a.addedAt, b.addedAt) || compareNullableDesc(a.capturedAt, b.capturedAt)
    if (sort === 'date-asc') {
      if (!a.capturedAt && !b.capturedAt) return a.title.localeCompare(b.title, 'fr')
      if (!a.capturedAt) return 1
      if (!b.capturedAt) return -1
      return a.capturedAt.localeCompare(b.capturedAt)
    }
    if (sort === 'place') return a.location.label.localeCompare(b.location.label, 'fr') || compareNullableDesc(a.capturedAt, b.capturedAt)
    return compareNullableDesc(a.capturedAt, b.capturedAt) || a.title.localeCompare(b.title, 'fr')
  })
}

export function yearsOf(media: MediaItem[]) {
  return [...new Set(media.map((item) => item.date?.slice(0, 4) ?? 'unknown'))].sort((a, b) => {
    if (a === 'unknown') return 1
    if (b === 'unknown') return -1
    return b.localeCompare(a)
  })
}

export function monthsOf(media: MediaItem[], year: string) {
  const months = [...new Set(media.filter((item) => year === 'all' || (item.date?.slice(0, 4) ?? 'unknown') === year).map((item) => item.date?.slice(0, 7) ?? 'unknown'))]
  return months.sort((a, b) => {
    if (a === 'unknown') return 1
    if (b === 'unknown') return -1
    return b.localeCompare(a)
  })
}

export function placeOptionsOf(media: MediaItem[]) {
  const options = new Map<string, string>()
  for (const item of media) {
    const { label, country, region, city } = item.location
    if (label === unknownPlace) options.set('unknown', unknownPlace)
    if (country) options.set(country, country)
    if (region) options.set(region, `${region}${country ? ` — ${country}` : ''}`)
    if (city) options.set(city, `${city}${country ? ` — ${country}` : ''}`)
    if (label !== unknownPlace) options.set(label, label)
  }
  return [...options.entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr'))
}

export function formatDate(item: MediaItem, includeTime = false) {
  if (!item.date) return unknownDate
  const date = new Date(`${item.date}T12:00:00Z`)
  const formatted = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
  const time = includeTime && item.capturedAt?.includes('T') ? item.capturedAt.slice(11, 16) : null
  return time ? `${formatted} · ${time}` : formatted
}

export function formatMonth(month: string) {
  if (month === 'unknown') return 'Date inconnue'
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, monthNumber - 1, 1)))
}

export function formatDuration(duration: number | null) {
  if (duration === null) return null
  const seconds = Math.max(0, Math.round(duration))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return hours > 0 ? `${hours} h ${String(minutes).padStart(2, '0')} min` : `${minutes}:${String(remainder).padStart(2, '0')}`
}

export function orientationLabel(orientation: number | null) {
  const labels: Record<number, string> = {
    1: 'Horizontale',
    2: 'Miroir horizontal',
    3: 'Rotation 180°',
    4: 'Miroir vertical',
    5: 'Transposition',
    6: 'Rotation 90°',
    7: 'Transverse',
    8: 'Rotation 270°',
  }
  return orientation ? labels[orientation] ?? null : null
}
