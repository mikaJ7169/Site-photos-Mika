export type MediaType = 'photo' | 'video'
export type ViewMode = 'gallery' | 'timeline' | 'places' | 'map'
export type SortMode = 'recent' | 'date-desc' | 'date-asc' | 'place'

export interface MediaLocation {
  city: string | null
  region: string | null
  country: string | null
  label: string
}

export interface ApproximateGps {
  latitude: number
  longitude: number
}

export interface DerivativeSource {
  src: string
  width: number
}

export interface MediaDerivatives {
  thumbnail: string
  sources: DerivativeSource[]
  full?: string
  poster?: string
  playback?: string
}

export interface MediaItem {
  id: string
  title: string
  description: string | null
  type: MediaType
  format: string
  capturedAt: string | null
  date: string | null
  dateLabel: string
  location: MediaLocation
  approximateGps: ApproximateGps | null
  width: number | null
  height: number | null
  duration: number | null
  orientation: number | null
  addedAt: string | null
  technical: Record<string, string>
  derivatives: MediaDerivatives
  originalUrl: string | null
}

export interface MediaManifest {
  version: 1
  site: 'FOCAL'
  author: 'Mika Juge'
  media: MediaItem[]
}

export interface MediaFilters {
  type: 'all' | MediaType
  year: string
  month: string
  place: string
  query: string
}

export const emptyFilters: MediaFilters = {
  type: 'all',
  year: 'all',
  month: 'all',
  place: 'all',
  query: '',
}
