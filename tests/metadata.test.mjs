import test from 'node:test'
import assert from 'node:assert/strict'
import {
  UNKNOWN_DATE,
  UNKNOWN_PLACE,
  approximateGps,
  classifyMedia,
  createManifest,
  createManifestEntry,
  extractCaptureDate,
  extractGps,
  normalizeCaptureDate,
  normalizeOrientation,
  parseCaptions,
  parseExcludePatterns,
  shouldExclude,
} from '../scripts/lib/metadata.mjs'

test('extrait DateTimeOriginal et conserve une date sans fuseau inventé', () => {
  assert.equal(extractCaptureDate({ 'EXIF:DateTimeOriginal': '2024:07:09 18:42:03' }), '2024-07-09T18:42:03')
  assert.equal(extractCaptureDate({ 'XMP:CreateDate': '2023-12-01T08:30:00+01:00' }), '2023-12-01T08:30:00')
  assert.equal(normalizeCaptureDate('2024-02-29'), '2024-02-29')
})

test('rejette les dates absentes ou impossibles', () => {
  assert.equal(extractCaptureDate({}), null)
  assert.equal(normalizeCaptureDate('0000:00:00 00:00:00'), null)
  assert.equal(normalizeCaptureDate('2023:02:29 10:00:00'), null)
  assert.equal(normalizeCaptureDate('non renseignée'), null)
})

test('convertit les coordonnées GPS et approxime leur exposition publique', () => {
  assert.deepEqual(extractGps({ GPSLatitude: 48.8566, GPSLongitude: 2.3522 }), { latitude: 48.8566, longitude: 2.3522 })
  const dms = extractGps({ 'GPS:GPSLatitude': '48° 51\' 29.760" N', 'GPS:GPSLongitude': '2° 21\' 7.920" E' })
  assert.ok(dms)
  assert.ok(Math.abs(dms.latitude - 48.8582667) < 0.000001)
  assert.deepEqual(approximateGps(dms), { latitude: 48.86, longitude: 2.35 })
})

test('respecte les références GPS sud et ouest', () => {
  assert.deepEqual(extractGps({ GPSLatitude: 33.86, GPSLatitudeRef: 'S', GPSLongitude: 151.2, GPSLongitudeRef: 'E' }), { latitude: -33.86, longitude: 151.2 })
  assert.deepEqual(extractGps({ GPSLatitude: 40.7, GPSLatitudeRef: 'N', GPSLongitude: 74, GPSLongitudeRef: 'W' }), { latitude: 40.7, longitude: -74 })
})

test('gère les coordonnées absentes ou invalides sans invention', () => {
  assert.equal(extractGps({}), null)
  assert.equal(extractGps({ GPSLatitude: 48.85 }), null)
  assert.equal(extractGps({ GPSLatitude: 91, GPSLongitude: 2 }), null)
  assert.equal(approximateGps(null), null)
})

test('distingue les formats pris en charge, non pris en charge et étrangers au portfolio', () => {
  assert.equal(classifyMedia('IMG_0001.HEIC'), 'photo')
  assert.equal(classifyMedia('sequence.MOV'), 'video')
  assert.equal(classifyMedia('RAW_01.CR3'), 'unsupported')
  assert.equal(classifyMedia('notes.txt'), 'other')
})

test('normalise les orientations EXIF courantes', () => {
  assert.equal(normalizeOrientation(6), 6)
  assert.equal(normalizeOrientation('Rotate 90 CW'), 6)
  assert.equal(normalizeOrientation('inconnue'), null)
})

test('exclut les fichiers privés par glob et les fichiers cachés', () => {
  const patterns = parseExcludePatterns('# privé\nprive/**\n*.nef\n')
  assert.equal(shouldExclude('prive/image.jpg', patterns), true)
  assert.equal(shouldExclude('prive/imbrique/image.jpg', patterns), true)
  assert.equal(shouldExclude('voyage/image.nef', patterns), true)
  assert.equal(shouldExclude('.image.jpg', []), true)
  assert.equal(shouldExclude('voyage/image.jpg', patterns), false)
})

test('lit les titres éditoriaux optionnels sans rendre de classement manuel obligatoire', () => {
  const captions = parseCaptions('# commentaire\nphoto.jpg | Titre choisi | Une description | avec un pipe\ninvalide\n')
  assert.deepEqual(captions.get('photo.jpg'), { title: 'Titre choisi', description: 'Une description | avec un pipe' })
  assert.equal(captions.size, 1)
  assert.equal(parseCaptions('').size, 0)
})

test('génère un manifeste avec les classeurs inconnus explicites et sans GPS précis', () => {
  const entry = createManifestEntry({
    id: 'abc',
    title: 'Sans métadonnées',
    type: 'photo',
    format: 'jpg',
    capturedAt: null,
    gps: null,
    location: null,
    derivatives: { thumbnail: 'generated/files/abc-480.webp', sources: [], full: 'generated/files/abc-full.webp' },
    originalUrl: 'generated/originals/abc.jpg',
  })
  assert.equal(entry.dateLabel, UNKNOWN_DATE)
  assert.equal(entry.location.label, UNKNOWN_PLACE)
  assert.equal(entry.approximateGps, null)
  const manifest = createManifest([entry])
  assert.equal(manifest.version, 1)
  assert.equal(manifest.site, 'FOCAL')
  assert.equal(manifest.author, 'Mika Juge')
  assert.deepEqual(manifest.media, [entry])
  assert.equal(JSON.stringify(manifest).includes('GPSLatitude'), false)
})
