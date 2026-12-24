import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import sharp from 'sharp'
import {
  classifyMedia,
  createManifest,
  createManifestEntry,
  extensionOf,
  extractCaptureDate,
  extractGps,
  locationLabel,
  makeMediaId,
  normalizeOrientation,
  parseCaptions,
  parseExcludePatterns,
  readTag,
  shouldExclude,
} from './lib/metadata.mjs'

const execFileAsync = promisify(execFile)
const root = process.env.FOCAL_ROOT ? path.resolve(process.env.FOCAL_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const originalsDirectory = path.join(root, 'media', 'originals')
const generatedDirectory = path.join(root, 'public', 'generated')
const filesDirectory = path.join(generatedDirectory, 'files')
const originalsOutputDirectory = path.join(generatedDirectory, 'originals')
const cacheDirectory = path.join(root, '.cache')
const derivativesCacheDirectory = path.join(cacheDirectory, 'derivatives')
const transformDirectory = path.join(cacheDirectory, 'transform')
const geocodingCachePath = path.join(cacheDirectory, 'geocoding.json')
const manifestPath = path.join(generatedDirectory, 'manifest.json')
const metadataOnly = process.argv.includes('--metadata-only')
const force = process.argv.includes('--force')
const derivativeVersion = 'focal-derivatives-v1'
function numericEnvironment(name, fallback) {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

const maximumOriginalBytes = numericEnvironment('MAX_ORIGINAL_BYTES', 90 * 1024 * 1024)
const maximumTotalOriginalBytes = numericEnvironment('MAX_TOTAL_ORIGINAL_BYTES', 450 * 1024 * 1024)
const externalOriginalsBaseUrl = process.env.ORIGINALS_BASE_URL?.replace(/\/+$/, '')
const allowedOutputs = new Set()

async function run(command, args, options = {}) {
  return execFileAsync(command, args, {
    cwd: root,
    maxBuffer: 128 * 1024 * 1024,
    ...options,
  })
}

async function exists(filePath) {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

async function access(filePath) {
  return stat(filePath)
}

async function walk(directory) {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const files = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const absolutePath = path.join(directory, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) files.push(...await walk(absolutePath))
    if (entry.isFile()) files.push(absolutePath)
  }
  return files
}

async function hashFile(filePath) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) hash.update(chunk)
  return hash.digest('hex')
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw new Error(`JSON illisible: ${path.relative(root, filePath)}`, { cause: error })
  }
}

async function commandExists(command) {
  try {
    await run(command, [command === 'ffprobe' || command === 'ffmpeg' ? '-version' : '--version'], { timeout: 10000 })
    return true
  } catch {
    return false
  }
}

async function assertCommand(command, purpose) {
  if (!await commandExists(command)) {
    throw new Error(`${command} est requis pour ${purpose}. Installez les prérequis documentés dans le README.`)
  }
}

function numberTag(tags, names) {
  for (const name of names) {
    const value = Number(readTag(tags, name))
    if (Number.isFinite(value) && value > 0) return value
  }
  return null
}

function safeString(value) {
  if (value === null || value === undefined) return null
  const normalized = String(value).trim().slice(0, 160)
  return normalized || null
}

function technicalMetadata(tags) {
  const technical = {}
  const strings = {
    camera: [readTag(tags, 'Make'), readTag(tags, 'Model')].map(safeString).filter(Boolean).join(' ') || null,
    lens: safeString(readTag(tags, 'LensModel') ?? readTag(tags, 'Lens')),
    iso: safeString(readTag(tags, 'ISO')),
    focalLength: safeString(readTag(tags, 'FocalLength')),
    aperture: safeString(readTag(tags, 'Aperture') ?? readTag(tags, 'FNumber')),
    exposure: safeString(readTag(tags, 'ExposureTime') ?? readTag(tags, 'ShutterSpeed')),
  }
  for (const [key, value] of Object.entries(strings)) {
    if (value) technical[key] = value
  }
  return technical
}

async function readExif(files) {
  await assertCommand('exiftool', 'lire les métadonnées EXIF/XMP')
  const records = new Map()
  for (let index = 0; index < files.length; index += 40) {
    const chunk = files.slice(index, index + 40)
    const { stdout, stderr } = await run('exiftool', ['-json', '-n', '-G1', '-a', '-s', '-charset', 'filename=UTF8', ...chunk])
    let parsed
    try {
      parsed = JSON.parse(stdout)
    } catch (error) {
      throw new Error(`ExifTool a retourné une réponse illisible. ${stderr}`, { cause: error })
    }
    for (const record of parsed) {
      const sourceFile = path.resolve(record.SourceFile)
      if (record.Error) throw new Error(`${path.relative(root, sourceFile)}: ${record.Error}`)
      records.set(sourceFile, record)
    }
  }
  return records
}

async function addedAt(relativePath) {
  try {
    const { stdout } = await run('git', ['log', '-1', '--diff-filter=A', '--format=%cI', '--', relativePath])
    return stdout.trim() || null
  } catch {
    return null
  }
}

function titleFromPath(relativePath) {
  const basename = path.basename(relativePath, path.extname(relativePath))
  return basename.replace(/[_-]+/g, ' ').trim() || basename
}

function publicPath(...segments) {
  return path.posix.join('generated', ...segments.map((segment) => segment.replaceAll(path.sep, '/')))
}

function outputPath(relativePublicPath) {
  return path.join(generatedDirectory, ...relativePublicPath.split('/').slice(1))
}

function externalUrl(relativePath) {
  const encoded = relativePath.split('/').map(encodeURIComponent).join('/')
  return `${externalOriginalsBaseUrl}/${encoded}`
}

async function imageDimensions(tags) {
  return {
    width: numberTag(tags, ['ImageWidth', 'ExifImageWidth', 'PixelXDimension']),
    height: numberTag(tags, ['ImageHeight', 'ExifImageHeight', 'PixelYDimension']),
  }
}

async function videoDimensions(sourceFile) {
  await assertCommand('ffprobe', 'lire les caractéristiques vidéo')
  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,duration:format=duration,format_name',
    '-of', 'json',
    sourceFile,
  ])
  const probe = JSON.parse(stdout)
  const stream = probe.streams?.[0]
  if (!stream?.width || !stream?.height) throw new Error('Aucune piste vidéo lisible détectée par ffprobe.')
  const duration = Number(stream.duration ?? probe.format?.duration)
  return {
    width: stream.width,
    height: stream.height,
    duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration * 100) / 100 : null,
  }
}

async function converterCommand() {
  if (await commandExists('magick')) return 'magick'
  if (await commandExists('convert')) return 'convert'
  return null
}

async function createWebp(sourceFile, destination, size, quality = 82) {
  await mkdir(path.dirname(destination), { recursive: true })
  try {
    await sharp(sourceFile, { limitInputPixels: 300_000_000 })
      .rotate()
      .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
      .webp({ quality, effort: 4 })
      .toFile(destination)
  } catch (sharpError) {
    const converter = await converterCommand()
    if (!converter) {
      throw new Error(`Image illisible ou format non pris en charge par sharp: ${path.basename(sourceFile)}. Installez ImageMagick pour les formats HEIC/TIFF complexes.`, { cause: sharpError })
    }
    const temporary = path.join(transformDirectory, `${path.basename(destination, '.webp')}-fallback.png`)
    await mkdir(transformDirectory, { recursive: true })
    try {
      await run(converter, [sourceFile, '-auto-orient', temporary], { timeout: 120000 })
      await sharp(temporary)
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .webp({ quality, effort: 4 })
        .toFile(destination)
    } catch (converterError) {
      throw new Error(`Impossible de générer le dérivé WebP de ${path.basename(sourceFile)} avec sharp ou ImageMagick.`, { cause: converterError })
    } finally {
      await rm(temporary, { force: true })
    }
  }
}

async function webpSource(relativePath) {
  const metadata = await sharp(outputPath(relativePath)).metadata()
  return { src: relativePath, width: metadata.width ?? 0 }
}

async function fingerprintFor(id) {
  return readJson(path.join(derivativesCacheDirectory, `${id}.json`), null)
}

async function derivativesAreCurrent(id, sourceHash, outputs) {
  if (force || metadataOnly) return false
  const fingerprint = await fingerprintFor(id)
  if (fingerprint?.version !== derivativeVersion || fingerprint?.sourceHash !== sourceHash) return false
  for (const output of outputs) {
    if (!await exists(output)) return false
  }
  return true
}

async function saveFingerprint(id, sourceHash) {
  await mkdir(derivativesCacheDirectory, { recursive: true })
  await writeFile(path.join(derivativesCacheDirectory, `${id}.json`), JSON.stringify({ version: derivativeVersion, sourceHash }, null, 2))
}

async function generatePhotoDerivatives(sourceFile, id, sourceHash, dimensions) {
  const largestDimension = Math.max(dimensions.width, dimensions.height)
  const sizes = [480, ...[960, 1600, 2400].filter((size) => size < largestDimension)]
  const fullSize = 3200
  const relativePaths = {
    thumbnail: publicPath('files', `${id}-480.webp`),
    full: publicPath('files', `${id}-full.webp`),
    sources: sizes.map((size) => publicPath('files', `${id}-${size}.webp`)),
  }
  const outputs = [relativePaths.thumbnail, relativePaths.full, ...relativePaths.sources].map(outputPath)
  outputs.forEach((output) => allowedOutputs.add(output))
  if (!metadataOnly && !await derivativesAreCurrent(id, sourceHash, outputs)) {
    for (const size of sizes) {
      await createWebp(sourceFile, outputPath(publicPath('files', `${id}-${size}.webp`)), size)
    }
    await createWebp(sourceFile, outputPath(relativePaths.full), fullSize, 88)
    await saveFingerprint(id, sourceHash)
  }
  const sources = []
  if (!metadataOnly) {
    for (const relativePath of relativePaths.sources) sources.push(await webpSource(relativePath))
    const full = await webpSource(relativePaths.full)
    if (!sources.some((source) => source.width === full.width)) sources.push(full)
  } else {
    sources.push(...relativePaths.sources.map((src, index) => ({ src, width: sizes[index] })))
  }
  const uniqueSources = [...new Map(sources.filter((source) => source.width > 0).map((source) => [source.width, source])).values()]
  return {
    thumbnail: relativePaths.thumbnail,
    sources: uniqueSources,
    full: relativePaths.full,
  }
}

async function generateVideoDerivatives(sourceFile, id, sourceHash, duration) {
  await assertCommand('ffmpeg', 'générer les posters et la version vidéo navigateur')
  const posterSizes = [480, 960, 1600]
  const relative = {
    thumbnail: publicPath('files', `${id}-poster-480.webp`),
    poster: publicPath('files', `${id}-poster-1600.webp`),
    playback: publicPath('files', `${id}-playback.mp4`),
    posters: posterSizes.map((size) => publicPath('files', `${id}-poster-${size}.webp`)),
  }
  const outputs = [...relative.posters, relative.playback].map(outputPath)
  outputs.forEach((output) => allowedOutputs.add(output))
  if (!metadataOnly && !await derivativesAreCurrent(id, sourceHash, outputs)) {
    await mkdir(transformDirectory, { recursive: true })
    const temporaryPoster = path.join(transformDirectory, `${id}-poster.png`)
    const posterTime = duration ? Math.min(1, duration / 2) : 0
    try {
      await run('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-ss', String(posterTime), '-i', sourceFile, '-frames:v', '1', temporaryPoster], { timeout: 120000 })
      for (const size of posterSizes) {
        await createWebp(temporaryPoster, outputPath(publicPath('files', `${id}-poster-${size}.webp`)), size)
      }
      await run('ffmpeg', [
        '-nostdin', '-v', 'error', '-y',
        '-i', sourceFile,
        '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', "scale=w='min(1920,iw)':h=-2",
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        outputPath(relative.playback),
      ], { timeout: 600000 })
      await saveFingerprint(id, sourceHash)
    } catch (error) {
      throw new Error(`Échec des dérivés vidéo pour ${path.basename(sourceFile)}: ${error.message}`, { cause: error })
    } finally {
      await rm(temporaryPoster, { force: true })
    }
  }
  const sources = []
  if (!metadataOnly) {
    for (const relativePath of relative.posters) sources.push(await webpSource(relativePath))
  } else {
    sources.push(...relative.posters.map((src, index) => ({ src, width: posterSizes[index] })))
  }
  const uniqueSources = [...new Map(sources.filter((source) => source.width > 0).map((source) => [source.width, source])).values()]
  return {
    thumbnail: relative.thumbnail,
    sources: uniqueSources,
    poster: relative.poster,
    playback: relative.playback,
  }
}

function createGeocoder() {
  return readJson(geocodingCachePath, { version: 1, entries: {} }).then((cache) => {
    let lastRequest = 0
    async function save() {
      await mkdir(cacheDirectory, { recursive: true })
      await writeFile(geocodingCachePath, JSON.stringify(cache, null, 2))
    }
    return async function reverse(gps) {
      const approximate = {
        latitude: Math.round(gps.latitude * 100) / 100,
        longitude: Math.round(gps.longitude * 100) / 100,
      }
      const key = `${approximate.latitude.toFixed(2)},${approximate.longitude.toFixed(2)}`
      if (Object.hasOwn(cache.entries, key)) return cache.entries[key]
      if (process.env.GEOCODING_DISABLED === '1') return null
      const endpoint = process.env.GEOCODING_ENDPOINT || 'https://nominatim.openstreetmap.org/reverse'
      const url = new URL(endpoint)
      url.searchParams.set('format', 'jsonv2')
      url.searchParams.set('lat', String(approximate.latitude))
      url.searchParams.set('lon', String(approximate.longitude))
      url.searchParams.set('zoom', '10')
      url.searchParams.set('addressdetails', '1')
      url.searchParams.set('accept-language', 'fr')
      if (process.env.GEOCODING_EMAIL) url.searchParams.set('email', process.env.GEOCODING_EMAIL)
      const wait = Math.max(0, 1100 - (Date.now() - lastRequest))
      if (wait) await delay(wait)
      lastRequest = Date.now()
      try {
        const response = await fetch(url, {
          headers: {
            Accept: 'application/json',
            'User-Agent': process.env.GEOCODING_USER_AGENT || 'FOCAL-Mika-Juge/1.0 (https://github.com/mikaJ7169/Site-photos-Mika)',
          },
          signal: AbortSignal.timeout(12000),
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const result = await response.json()
        const address = result.address ?? {}
        const location = {
          city: safeString(address.city ?? address.town ?? address.village ?? address.municipality ?? address.hamlet),
          region: safeString(address.state ?? address.region ?? address.province ?? address.county),
          country: safeString(address.country),
        }
        cache.entries[key] = location
        await save()
        return location
      } catch (error) {
        console.warn(`Géocodage indisponible pour ${key}: ${error.message}. Classement en ${locationLabel(null)}.`)
        return null
      }
    }
  })
}

async function generateOgImage(featuredPhoto) {
  const destination = path.join(generatedDirectory, 'og-image.jpg')
  allowedOutputs.add(destination)
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#0b0c0e" fill-opacity="${featuredPhoto ? '0.38' : '1'}"/><path d="M72 82H330M72 82V210M1128 548H870M1128 548V420" stroke="#d9ff63" stroke-width="2"/><text x="72" y="500" fill="#f4f4f0" font-family="Arial, sans-serif" font-size="76" font-weight="600" letter-spacing="12">FOCAL</text><text x="76" y="552" fill="#d9ff63" font-family="Arial, sans-serif" font-size="28" letter-spacing="4">MIKA JUGE</text></svg>`)
  await mkdir(generatedDirectory, { recursive: true })
  if (featuredPhoto && !metadataOnly) {
    const background = await sharp(outputPath(featuredPhoto.derivatives.full))
      .resize(1200, 630, { fit: 'cover' })
      .modulate({ brightness: 0.55 })
      .jpeg({ quality: 88 })
      .toBuffer()
    await sharp(background).composite([{ input: overlay }]).jpeg({ quality: 90 }).toFile(destination)
  } else {
    await sharp(overlay).jpeg({ quality: 90 }).toFile(destination)
  }
}

async function pruneGenerated() {
  const files = await walk(generatedDirectory)
  for (const file of files) {
    if (!allowedOutputs.has(file)) await rm(file, { force: true })
  }
}

async function main() {
  await mkdir(filesDirectory, { recursive: true })
  await mkdir(originalsOutputDirectory, { recursive: true })
  await rm(manifestPath, { force: true })
  const excludeContent = await readFile(path.join(root, 'media', 'exclude.txt'), 'utf8').catch(() => '')
  const excludePatterns = parseExcludePatterns(excludeContent)
  const captionsContent = await readFile(path.join(root, 'media', 'captions.txt'), 'utf8').catch(() => '')
  const captions = parseCaptions(captionsContent)
  const allFiles = await walk(originalsDirectory)
  const candidates = []
  const errors = []
  for (const sourceFile of allFiles) {
    const relativePath = path.relative(originalsDirectory, sourceFile).replaceAll(path.sep, '/')
    if (shouldExclude(relativePath, excludePatterns)) continue
    const type = classifyMedia(relativePath)
    if (type === 'other') continue
    if (type === 'unsupported') {
      errors.push(`${relativePath}: format non pris en charge. Consultez la liste des formats dans le README.`)
      continue
    }
    candidates.push({ sourceFile, relativePath, type })
  }
  const totalBytes = (await Promise.all(candidates.map(async ({ sourceFile }) => (await stat(sourceFile)).size))).reduce((sum, size) => sum + size, 0)
  if (!externalOriginalsBaseUrl) {
    for (const candidate of candidates) {
      const size = (await stat(candidate.sourceFile)).size
      if (size > maximumOriginalBytes) errors.push(`${candidate.relativePath}: original de ${size} octets supérieur à MAX_ORIGINAL_BYTES=${maximumOriginalBytes}. Configurez ORIGINALS_BASE_URL ou Git LFS sans recompresser l'original.`)
    }
    if (totalBytes > maximumTotalOriginalBytes) errors.push(`Les originaux totalisent ${totalBytes} octets, au-dessus de MAX_TOTAL_ORIGINAL_BYTES=${maximumTotalOriginalBytes}. Configurez ORIGINALS_BASE_URL pour les servir hors de GitHub Pages.`)
  }
  if (errors.length) throw new Error(`Génération interrompue:\n- ${errors.join('\n- ')}`)
  const exifRecords = candidates.length ? await readExif(candidates.map(({ sourceFile }) => sourceFile)) : new Map()
  const reverseGeocode = await createGeocoder()
  const entries = []
  for (const candidate of candidates) {
    const { sourceFile, relativePath, type } = candidate
    try {
      const tags = exifRecords.get(path.resolve(sourceFile))
      if (!tags) throw new Error('Métadonnées absentes de la réponse ExifTool.')
      const id = makeMediaId(relativePath)
      const sourceHash = await hashFile(sourceFile)
      const capturedAt = extractCaptureDate(tags)
      const gps = extractGps(tags)
      const location = gps ? await reverseGeocode(gps) : null
      const dimensions = type === 'photo' ? await imageDimensions(tags) : await videoDimensions(sourceFile)
      if (!dimensions.width || !dimensions.height) throw new Error('Dimensions du média illisibles.')
      const derivatives = type === 'photo'
        ? await generatePhotoDerivatives(sourceFile, id, sourceHash, dimensions)
        : await generateVideoDerivatives(sourceFile, id, sourceHash, dimensions.duration)
      let originalUrl
      if (externalOriginalsBaseUrl) {
        originalUrl = externalUrl(relativePath)
      } else {
        const originalRelative = publicPath('originals', `${id}${extensionOf(relativePath)}`)
        const destination = outputPath(originalRelative)
        allowedOutputs.add(destination)
        originalUrl = originalRelative
        if (!metadataOnly) {
          await rm(destination, { force: true })
          await copyFile(sourceFile, destination)
          const [sourceStat, copyStat] = await Promise.all([stat(sourceFile), stat(destination)])
          if (sourceStat.size !== copyStat.size) throw new Error('La copie de contrôle du original a une taille différente.')
        }
      }
      const caption = captions.get(path.basename(relativePath))
      entries.push(createManifestEntry({
        id,
        title: caption?.title ?? titleFromPath(relativePath),
        description: caption?.description ?? null,
        type,
        format: extensionOf(relativePath).slice(1).toUpperCase(),
        capturedAt,
        gps,
        location,
        width: Math.round(dimensions.width),
        height: Math.round(dimensions.height),
        duration: dimensions.duration ?? null,
        orientation: normalizeOrientation(readTag(tags, 'Orientation')),
        addedAt: await addedAt(path.join('media', 'originals', relativePath).replaceAll(path.sep, '/')),
        technical: technicalMetadata(tags),
        derivatives,
        originalUrl,
      }))
      console.log(`[média] ${relativePath} — ${capturedAt ?? 'Date inconnue'} — ${locationLabel(location)}`)
    } catch (error) {
      errors.push(`${relativePath}: ${error.message}`)
    }
  }
  if (errors.length) throw new Error(`Génération interrompue, aucun site incomplet ne sera publié:\n- ${errors.join('\n- ')}`)
  const featuredPhoto = entries.find((entry) => entry.type === 'photo')
  await generateOgImage(featuredPhoto)
  allowedOutputs.add(manifestPath)
  await writeFile(manifestPath, `${JSON.stringify(createManifest(entries), null, 2)}\n`)
  if (!metadataOnly) await pruneGenerated()
  const unknownDates = entries.filter((entry) => !entry.date).length
  const unknownPlaces = entries.filter((entry) => entry.location.label === locationLabel(null)).length
  console.log(`Manifeste généré: ${entries.length} média(s), ${unknownDates} date(s) inconnue(s), ${unknownPlaces} lieu(x) inconnu(s).`)
}

main().catch((error) => {
  console.error(`\nFOCAL — échec de la génération des médias\n${error.message}`)
  process.exitCode = 1
})
