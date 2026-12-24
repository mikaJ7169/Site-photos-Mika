export function assetUrl(path: string) {
  if (/^(?:https?:)?\/\//.test(path) || /^(?:data|blob):/.test(path)) return path
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`
}

export function sourceSet(sources: { src: string; width: number }[]) {
  return sources.map((source) => `${assetUrl(source.src)} ${source.width}w`).join(', ')
}
