import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import sharp from 'sharp'

const execFileAsync = promisify(execFile)
const scriptPath = fileURLToPath(new URL('../scripts/generate-media.mjs', import.meta.url))

async function run(command, args, options = {}) {
  return execFileAsync(command, args, { maxBuffer: 32 * 1024 * 1024, ...options })
}

async function temporaryRoot(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'focal-integration-'))
  await mkdir(path.join(root, 'media', 'originals'), { recursive: true })
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

async function generate(root, environment = {}) {
  try {
    return await run(process.execPath, [scriptPath], {
      env: { ...process.env, FOCAL_ROOT: root, GEOCODING_DISABLED: '1', ...environment },
      timeout: 180000,
    })
  } catch (error) {
    throw new Error(`${error.stderr ?? ''}\n${error.message}`)
  }
}

async function digest(filePath) {
  return createHash('sha256').update(await readFile(filePath)).digest('hex')
}

async function outputExists(root, publicPath) {
  return stat(path.join(root, 'public', ...publicPath.split('/'))).then(() => true).catch(() => false)
}

test('génère les dérivés, géocode avec cache et préserve les originaux', async (t) => {
  const root = await temporaryRoot(t)
  const originals = path.join(root, 'media', 'originals')
  const photoPath = path.join(originals, 'paris.jpg')
  const unknownPath = path.join(originals, 'archive.png')
  const privatePath = path.join(originals, 'prive.jpg')
  const videoPath = path.join(originals, 'sequence.mov')
  await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 45, g: 85, b: 105 } } }).jpeg().toFile(photoPath)
  await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 90, g: 70, b: 55 } } }).png().toFile(unknownPath)
  await sharp({ create: { width: 320, height: 240, channels: 3, background: 'red' } }).jpeg().toFile(privatePath)
  await run('exiftool', ['-overwrite_original', '-DateTimeOriginal=2022:04:05 10:30:00', '-GPSLatitude=48.8566', '-GPSLatitudeRef=N', '-GPSLongitude=2.3522', '-GPSLongitudeRef=E', '-Orientation#=6', photoPath])
  await run('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-metadata', 'creation_time=2021-03-04T10:00:00Z', videoPath], { timeout: 120000 })
  await writeFile(path.join(root, 'media', 'exclude.txt'), 'prive.jpg\n')
  await Promise.all([photoPath, unknownPath, privatePath, videoPath].map((file) => chmod(file, 0o444)))
  const sourceHashes = new Map(await Promise.all([photoPath, unknownPath, privatePath, videoPath].map(async (file) => [file, await digest(file)])))
  const requests = []
  const server = createServer((request, response) => {
    requests.push(request.url)
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ address: { city: 'Paris', state: 'Île-de-France', country: 'France' } }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => {
    if (server.listening) server.close(resolve)
    else resolve()
  }))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}/reverse`
  await generate(root, { GEOCODING_ENDPOINT: endpoint, GEOCODING_DISABLED: '0', GEOCODING_USER_AGENT: 'FOCAL-integration-test/1.0' })
  assert.equal(requests.length, 1)
  assert.match(requests[0], /lat=48\.86/)
  assert.match(requests[0], /lon=2\.35/)
  const manifestPath = path.join(root, 'public', 'generated', 'manifest.json')
  const manifestText = await readFile(manifestPath, 'utf8')
  const manifest = JSON.parse(manifestText)
  assert.equal(manifest.media.length, 3)
  assert.equal(manifest.media.some((item) => item.title === 'prive'), false)
  const photo = manifest.media.find((item) => item.format === 'JPG')
  const unknown = manifest.media.find((item) => item.format === 'PNG')
  const video = manifest.media.find((item) => item.format === 'MOV')
  assert.equal(photo.capturedAt, '2022-04-05T10:30:00')
  assert.equal(photo.location.city, 'Paris')
  assert.equal(photo.location.region, 'Île-de-France')
  assert.equal(photo.location.country, 'France')
  assert.deepEqual(photo.approximateGps, { latitude: 48.86, longitude: 2.35 })
  assert.equal(photo.orientation, 6)
  assert.equal(photo.width, 1200)
  assert.equal(photo.height, 800)
  assert.equal(new Set(photo.derivatives.sources.map((source) => source.width)).size, photo.derivatives.sources.length)
  assert.equal(unknown.dateLabel, 'Date inconnue')
  assert.equal(unknown.location.label, 'Lieu inconnu')
  assert.equal(unknown.approximateGps, null)
  assert.ok(video.duration > 0)
  assert.equal(manifestText.includes('48.8566'), false)
  assert.equal(await outputExists(root, photo.derivatives.full), true)
  assert.equal(await outputExists(root, video.derivatives.poster), true)
  assert.equal(await outputExists(root, video.derivatives.playback), true)
  for (const [source, hash] of sourceHashes) assert.equal(await digest(source), hash)
  assert.equal(await digest(path.join(root, 'public', ...photo.originalUrl.split('/'))), sourceHashes.get(photoPath))
  const cache = JSON.parse(await readFile(path.join(root, '.cache', 'geocoding.json'), 'utf8'))
  assert.equal(cache.entries['48.86,2.35'].city, 'Paris')
  const derivativePath = path.join(root, 'public', ...photo.derivatives.full.split('/'))
  const firstMtime = (await stat(derivativePath)).mtimeMs
  await new Promise((resolve) => server.close(resolve))
  await generate(root, { GEOCODING_ENDPOINT: endpoint, GEOCODING_DISABLED: '0' })
  const secondManifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  assert.equal(secondManifest.media.find((item) => item.format === 'JPG').location.city, 'Paris')
  assert.equal((await stat(derivativePath)).mtimeMs, firstMtime)
})

test('génère un WebP depuis un HEIC sans modifier son original', async (t) => {
  const root = await temporaryRoot(t)
  const heicPath = path.join(root, 'media', 'originals', 'iphone.heic')
  try {
    await run('convert', ['-size', '320x240', 'gradient:#263b52-#b06b4f', heicPath], { timeout: 120000 })
  } catch {
    t.skip('L’encodeur HEIC d’ImageMagick n’est pas disponible sur cette machine.')
    return
  }
  const originalHash = await digest(heicPath)
  await generate(root)
  const manifest = JSON.parse(await readFile(path.join(root, 'public', 'generated', 'manifest.json'), 'utf8'))
  assert.equal(manifest.media.length, 1)
  assert.equal(manifest.media[0].format, 'HEIC')
  assert.equal(await outputExists(root, manifest.media[0].derivatives.full), true)
  assert.equal(await digest(heicPath), originalHash)
})

test('refuse explicitement un format non pris en charge', async (t) => {
  const root = await temporaryRoot(t)
  await writeFile(path.join(root, 'media', 'originals', 'image.cr3'), 'fixture')
  await assert.rejects(generate(root), /format non pris en charge/)
  await assert.rejects(stat(path.join(root, 'public', 'generated', 'manifest.json')))
})

test('refuse explicitement un média corrompu', async (t) => {
  const root = await temporaryRoot(t)
  await writeFile(path.join(root, 'media', 'originals', 'corrompu.jpg'), 'ceci n’est pas une image')
  await assert.rejects(generate(root), /ExifTool|format|corrompu/i)
  await assert.rejects(stat(path.join(root, 'public', 'generated', 'manifest.json')))
})
