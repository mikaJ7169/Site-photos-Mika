import { createHash } from 'node:crypto'

export const UNKNOWN_DATE = 'Date inconnue'
export const UNKNOWN_PLACE = 'Lieu inconnu'

const photoExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff', '.heic', '.heif'])
const videoExtensions = new Set(['.mp4', '.mov', '.m4v', '.webm', '.ogv', '.avi', '.mkv'])
const unsupportedMediaExtensions = new Set(['.cr2', '.cr3', '.nef', '.arw', '.dng', '.psd', '.wmv', '.flv'])

export function extensionOf(filePath) {
  const basename = filePath.replaceAll('\\', '/').split('/').pop() ?? ''
  const dot = basename.lastIndexOf('.')
  return dot > 0 ? basename.slice(dot).toLowerCase() : ''
}

export function classifyMedia(filePath) {
  const extension = extensionOf(filePath)
  if (photoExtensions.has(extension)) return 'photo'
  if (videoExtensions.has(extension)) return 'video'
  if (unsupportedMediaExtensions.has(extension)) return 'unsupported'
  return 'other'
}

export function readTag(tags, name) {
  if (Object.hasOwn(tags, name)) return tags[name]
  const expected = name.toLowerCase()
  const entry = Object.entries(tags).find(([key]) => key.split(':').pop()?.toLowerCase() === expected)
  return entry?.[1]
}

export function normalizeCaptureDate(value) {
  if (value === null || value === undefined) return null
  const input = String(value).trim()
  const match = input.match(/^(\d{4})[:-](\d{2})[:-](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/)
  if (!match) return null
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText ?? 0)
  const minute = Number(minuteText ?? 0)
  const second = Number(secondText ?? 0)
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null
  const validation = new Date(Date.UTC(year, month - 1, day))
  if (validation.getUTCFullYear() !== year || validation.getUTCMonth() !== month - 1 || validation.getUTCDate() !== day) return null
  const date = `${yearText}-${monthText}-${dayText}`
  return hourText === undefined ? date : `${date}T${hourText}:${minuteText}:${secondText ?? '00'}`
}

export function extractCaptureDate(tags) {
  for (const name of ['DateTimeOriginal', 'CreateDate', 'MediaCreateDate', 'TrackCreateDate', 'CreationDate']) {
    const normalized = normalizeCaptureDate(readTag(tags, name))
    if (normalized) return normalized
  }
  return null
}

function parseCoordinate(value, positiveHemisphere, negativeHemisphere) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value === null || value === undefined) return null
  const input = String(value).trim()
  if (!input) return null
  if (/^-?\d+(?:\.\d+)?$/.test(input)) return Number(input)
  const numbers = input.match(/-?\d+(?:\.\d+)?/g)?.map(Number)
  if (!numbers?.length) return null
  const hemisphere = input.match(/[NSEW]/i)?.[0].toUpperCase()
  let coordinate = Math.abs(numbers[0])
  if (numbers.length > 1) coordinate += Math.abs(numbers[1]) / 60
  if (numbers.length > 2) coordinate += Math.abs(numbers[2]) / 3600
  if (numbers[0] < 0 || hemisphere === negativeHemisphere) coordinate *= -1
  if (hemisphere && hemisphere !== positiveHemisphere && hemisphere !== negativeHemisphere) return null
  return coordinate
}

export function extractGps(tags) {
  let latitude = parseCoordinate(readTag(tags, 'GPSLatitude'), 'N', 'S')
  let longitude = parseCoordinate(readTag(tags, 'GPSLongitude'), 'E', 'W')
  if (latitude === null || longitude === null) return null
  const latitudeRef = String(readTag(tags, 'GPSLatitudeRef') ?? '').toUpperCase()
  const longitudeRef = String(readTag(tags, 'GPSLongitudeRef') ?? '').toUpperCase()
  if (latitudeRef === 'N' || latitudeRef === 'S') latitude = (latitudeRef === 'S' ? -1 : 1) * Math.abs(latitude)
  if (longitudeRef === 'E' || longitudeRef === 'W') longitude = (longitudeRef === 'W' ? -1 : 1) * Math.abs(longitude)
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null
  return { latitude, longitude }
}

export function approximateGps(gps) {
  if (!gps) return null
  return {
    latitude: Math.round(gps.latitude * 100) / 100,
    longitude: Math.round(gps.longitude * 100) / 100,
  }
}

export function normalizeOrientation(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 8) return value
  const input = String(value ?? '').toLowerCase()
  const labels = [
    ['horizontal', 1],
    ['mirror horizontal', 2],
    ['rotate 180', 3],
    ['mirror vertical', 4],
    ['mirror horizontal and rotate 270', 5],
    ['rotate 90', 6],
    ['mirror horizontal and rotate 90', 7],
    ['rotate 270', 8],
  ]
  return labels.find(([label]) => input.includes(label))?.[1] ?? null
}

export function parseExcludePatterns(content) {
  return String(content)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
}

function globToRegExp(pattern) {
  let normalized = pattern.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+|\/+$/g, '')
  if (pattern.endsWith('/')) normalized += '**'
  const escaped = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*|\*/g, (match) => match === '**' ? '.*' : '[^/]*')
    .replaceAll('?', '[^/]')
  return new RegExp(`^${escaped}$`)
}

export function shouldExclude(relativePath, patterns) {
  const normalized = relativePath.replaceAll('\\', '/').replace(/^\.\//, '')
  if (normalized.split('/').some((segment) => segment.startsWith('.'))) return true
  const basename = normalized.split('/').pop() ?? normalized
  return patterns.some((pattern) => {
    const expression = globToRegExp(pattern)
    return expression.test(normalized) || (!pattern.includes('/') && expression.test(basename))
  })
}

export function makeMediaId(relativePath) {
  return createHash('sha256').update(relativePath.replaceAll('\\', '/')).digest('hex').slice(0, 20)
}

export function locationLabel(location) {
  if (!location) return UNKNOWN_PLACE
  const label = [location.city, location.region, location.country].filter(Boolean).join(', ')
  return label || UNKNOWN_PLACE
}

export function parseCaptions(content) {
  const captions = new Map()
  for (const rawLine of String(content).split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const [file, title, ...description] = line.split('|').map((value) => value.trim())
    const basename = String(file ?? '').replaceAll('\\', '/').split('/').pop()
    if (!basename || !title) continue
    captions.set(basename, {
      title: title.slice(0, 160),
      description: description.join(' | ').trim().slice(0, 500) || null,
    })
  }
  return captions
}

export function createManifestEntry(input) {
  const capturedAt = input.capturedAt ?? null
  const location = input.location ?? null
  return {
    id: input.id,
    title: input.title,
    description: input.description ?? null,
    type: input.type,
    format: input.format,
    capturedAt,
    date: capturedAt ? capturedAt.slice(0, 10) : null,
    dateLabel: capturedAt ? capturedAt.slice(0, 10) : UNKNOWN_DATE,
    location: {
      city: location?.city ?? null,
      region: location?.region ?? null,
      country: location?.country ?? null,
      label: locationLabel(location),
    },
    approximateGps: approximateGps(input.gps),
    width: input.width ?? null,
    height: input.height ?? null,
    duration: input.duration ?? null,
    orientation: input.orientation ?? null,
    addedAt: input.addedAt ?? null,
    technical: input.technical ?? {},
    derivatives: input.derivatives,
    originalUrl: input.originalUrl ?? null,
  }
}

export function createManifest(media) {
  return {
    version: 1,
    site: 'FOCAL',
    author: 'Mika Juge',
    media: [...media].sort((a, b) => a.id.localeCompare(b.id)),
  }
}
