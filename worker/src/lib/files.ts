export const MAX_FILES_PER_BATCH = 8

export const supportedExtensions = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'avif', 'tif', 'tiff', 'heic', 'heif',
  'mp4', 'mov', 'm4v', 'webm', 'ogv', 'avi', 'mkv',
])

export interface UploadFileInput {
  name: string
  type: string
  size: number
  contentBase64: string
}

export interface ValidatedUploadFile extends UploadFileInput {
  name: string
  bytes: Uint8Array
}

export class UploadValidationError extends Error {
  status = 400
}

export function extensionOf(filename: string) {
  const basename = filename.split('/').pop() ?? filename
  const dot = basename.lastIndexOf('.')
  return dot > 0 ? basename.slice(dot + 1).toLowerCase() : ''
}

export function sanitizeFilename(input: string) {
  const basename = String(input).replaceAll('\\', '/').split('/').pop() ?? ''
  const normalized = basename
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .replace(/-{2,}/g, '-')
  if (!normalized || normalized.length > 180 || !extensionOf(normalized)) {
    throw new UploadValidationError('Nom de fichier invalide.')
  }
  return normalized
}

function decodeBase64(content: string, maximumBytes: number) {
  if (!content || content.length > Math.ceil(maximumBytes / 3) * 4 + 4) {
    throw new UploadValidationError('Contenu Base64 invalide ou trop volumineux.')
  }
  try {
    const binary = atob(content)
    return Uint8Array.from(binary, (character) => character.charCodeAt(0))
  } catch {
    throw new UploadValidationError('Contenu Base64 invalide.')
  }
}

function matches(bytes: Uint8Array, offset: number, expected: number[]) {
  return expected.every((value, index) => bytes[offset + index] === value)
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

function hasValidSignature(bytes: Uint8Array, extension: string) {
  if (extension === 'jpg' || extension === 'jpeg') return matches(bytes, 0, [0xff, 0xd8, 0xff])
  if (extension === 'png') return matches(bytes, 0, [0x89, 0x50, 0x4e, 0x47])
  if (extension === 'tif' || extension === 'tiff') return matches(bytes, 0, [0x49, 0x49, 0x2a, 0x00]) || matches(bytes, 0, [0x4d, 0x4d, 0x00, 0x2a])
  if (extension === 'webm' || extension === 'mkv') return matches(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3])
  if (extension === 'ogv') return ascii(bytes, 0, 4) === 'OggS'
  if (extension === 'webp') return ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP'
  if (extension === 'avi') return ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'AVI '
  if (['mp4', 'mov', 'm4v', 'heic', 'heif', 'avif'].includes(extension)) return ascii(bytes, 4, 4) === 'ftyp'
  return false
}

export function validateUploadFile(input: UploadFileInput, maximumBytes: number): ValidatedUploadFile {
  if (!input || typeof input.name !== 'string' || typeof input.contentBase64 !== 'string') {
    throw new UploadValidationError('Fichier invalide.')
  }
  const name = sanitizeFilename(input.name)
  const extension = extensionOf(name)
  if (!supportedExtensions.has(extension)) throw new UploadValidationError(`Format non pris en charge: ${extension || 'inconnu'}.`)
  if (!Number.isInteger(input.size) || input.size <= 0 || input.size > maximumBytes) {
    throw new UploadValidationError(`${name} dépasse la taille maximale de ${maximumBytes} octets.`)
  }
  const bytes = decodeBase64(input.contentBase64, maximumBytes)
  if (bytes.length !== input.size) throw new UploadValidationError(`La taille déclarée de ${name} ne correspond pas à son contenu.`)
  if (!hasValidSignature(bytes, extension)) throw new UploadValidationError(`Le contenu de ${name} ne correspond pas à son extension.`)
  return { ...input, name, bytes }
}

export function validateUploadBatch(inputs: UploadFileInput[], maximumFileBytes: number, maximumBatchBytes: number) {
  if (!Array.isArray(inputs) || inputs.length === 0 || inputs.length > MAX_FILES_PER_BATCH) {
    throw new UploadValidationError(`Sélectionnez entre 1 et ${MAX_FILES_PER_BATCH} fichiers.`)
  }
  const total = inputs.reduce((sum, input) => sum + (input && Number.isFinite(input.size) ? input.size : 0), 0)
  if (total > maximumBatchBytes) throw new UploadValidationError(`Le lot dépasse la taille maximale de ${maximumBatchBytes} octets.`)
  return inputs.map((input) => validateUploadFile(input, maximumFileBytes))
}

export function mediaPathFor(filename: string, existingPaths: Set<string>, suffix: string, forceUnique = false) {
  const extension = extensionOf(filename)
  const stem = filename.slice(0, filename.length - extension.length - 1)
  let candidate = filename
  let counter = 1
  while ((forceUnique && counter === 1) || existingPaths.has(`media/originals/${candidate}`)) {
    candidate = `${stem}-${suffix}${counter > 1 ? `-${counter}` : ''}.${extension}`
    counter += 1
    if (counter > 100) throw new UploadValidationError('Impossible de générer un nom de fichier unique.')
  }
  return `media/originals/${candidate}`
}
