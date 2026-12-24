import { useCallback, useEffect, useRef, useState } from 'react'
import type { TouchEvent } from 'react'
import type { MediaItem } from '../types'
import { assetUrl, sourceSet } from '../lib/assets'
import { formatDate, formatDuration, orientationLabel } from '../lib/media'

interface LightboxProps {
  items: MediaItem[]
  index: number
  onClose: () => void
  onIndexChange: (index: number) => void
  initialPlaying?: boolean
}

function nextPhotoIndex(items: MediaItem[], index: number) {
  for (let offset = 1; offset <= items.length; offset += 1) {
    const candidate = (index + offset) % items.length
    if (items[candidate].type === 'photo') return candidate
  }
  return -1
}

const technicalLabels: Record<string, string> = {
  camera: 'Appareil',
  lens: 'Objectif',
  iso: 'ISO',
  focalLength: 'Focale',
  aperture: 'Ouverture',
  exposure: 'Exposition',
}

export function Lightbox({ items, index, onClose, onIndexChange, initialPlaying = false }: LightboxProps) {
  const item = items[index]
  const containerRef = useRef<HTMLDivElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const [playing, setPlaying] = useState(initialPlaying)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [failedId, setFailedId] = useState<string | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const hasPhotos = items.some((media) => media.type === 'photo')
  const goPrevious = useCallback(() => {
    setPlaying(false)
    onIndexChange((index - 1 + items.length) % items.length)
  }, [index, items.length, onIndexChange])
  const goNext = useCallback(() => {
    setPlaying(false)
    onIndexChange((index + 1) % items.length)
  }, [index, items.length, onIndexChange])

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    containerRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowLeft') goPrevious()
      if (event.key === 'ArrowRight') goNext()
      if (event.key === 'Tab') {
        const focusable = containerRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], video[controls], [tabindex="0"]')
        if (!focusable?.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === containerRef.current)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [goNext, goPrevious, onClose])

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  useEffect(() => {
    if (!playing || item.type !== 'photo') return
    const timer = window.setTimeout(() => {
      const next = nextPhotoIndex(items, index)
      if (next >= 0) onIndexChange(next)
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [playing, item.type, items, index, onIndexChange])

  if (!item) return null
  const image = item.derivatives.full ?? item.derivatives.sources.at(-1)?.src ?? item.derivatives.thumbnail
  const loaded = loadedId === item.id
  const failed = failedId === item.id
  const duration = formatDuration(item.duration)
  const orientation = orientationLabel(item.orientation)

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await containerRef.current?.requestFullscreen()
    } catch {
      setFullscreen(false)
    }
  }

  function toggleSlideshow() {
    if (playing) {
      setPlaying(false)
      return
    }
    if (item.type !== 'photo') {
      const next = nextPhotoIndex(items, index)
      if (next >= 0) onIndexChange(next)
    }
    setPlaying(true)
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    const touch = event.changedTouches[0]
    touchStart.current = { x: touch.clientX, y: touch.clientY }
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (!touchStart.current) return
    const touch = event.changedTouches[0]
    const deltaX = touch.clientX - touchStart.current.x
    const deltaY = touch.clientY - touchStart.current.y
    if (Math.abs(deltaX) > 55 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
      if (deltaX > 0) goPrevious()
      else goNext()
    }
    touchStart.current = null
  }

  return (
    <div className="lightbox" ref={containerRef} role="dialog" aria-modal="true" aria-labelledby="lightbox-title" tabIndex={-1}>
      <header className="lightbox__header"><div><span className="lightbox__counter">{String(index + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span><span className="lightbox__type">{item.type === 'photo' ? 'Photographie' : 'Vidéo'} · {item.format}</span></div><div className="lightbox__tools">{hasPhotos && <button type="button" aria-pressed={playing} aria-label={playing ? 'Mettre le diaporama en pause' : 'Lancer le diaporama'} onClick={toggleSlideshow}><span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span><span>{playing ? 'Pause' : 'Diaporama'}</span></button>}<button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Quitter le plein écran' : 'Afficher en plein écran'}><span aria-hidden="true">⛶</span><span>Plein écran</span></button><button type="button" onClick={onClose} aria-label="Fermer la visionneuse"><span aria-hidden="true">×</span><span>Fermer</span></button></div></header>
      <div className="lightbox__body">
        {items.length > 1 && <button className="lightbox__arrow lightbox__arrow--previous" type="button" onClick={goPrevious} aria-label="Média précédent">←</button>}
        <div className="lightbox__stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div className={`lightbox__media${loaded || item.type === 'video' ? ' is-loaded' : ''}`} key={item.id}>
            {!loaded && !failed && item.type === 'photo' && <div className="lightbox__loader" role="status"><span />Chargement haute définition</div>}
            {item.type === 'photo' ? !failed ? <img src={assetUrl(image)} srcSet={item.derivatives.sources.length ? sourceSet(item.derivatives.sources) : undefined} sizes="100vw" alt={item.title} onLoad={() => setLoadedId(item.id)} onError={() => setFailedId(item.id)} /> : <p className="lightbox__error" role="alert">Cette image ne peut pas être affichée. Vous pouvez essayer de télécharger l’original.</p> : failed ? <p className="lightbox__error" role="alert">La lecture de cette vidéo a échoué.</p> : item.derivatives.playback ? <video src={assetUrl(item.derivatives.playback)} poster={assetUrl(item.derivatives.poster ?? item.derivatives.thumbnail)} controls preload="metadata" playsInline aria-label={`Lecture de ${item.title}`} onError={() => setFailedId(item.id)} /> : <p className="lightbox__error" role="alert">Aucune version navigateur de cette vidéo n’est disponible.</p>}
          </div>
        </div>
        {items.length > 1 && <button className="lightbox__arrow lightbox__arrow--next" type="button" onClick={goNext} aria-label="Média suivant">→</button>}
        <aside className="lightbox__info">
          <p className="eyebrow"><span /> Fiche du média</p>
          <h2 id="lightbox-title">{item.title}</h2>
          <p className="lightbox__location">{item.location.label}</p>
          <dl className="lightbox__metadata">
            <div><dt>Date</dt><dd>{formatDate(item, true)}</dd></div>
            {item.width && item.height && <div><dt>Dimensions</dt><dd>{item.width} × {item.height} px</dd></div>}
            {duration && <div><dt>Durée</dt><dd>{duration}</dd></div>}
            {orientation && <div><dt>Orientation</dt><dd>{orientation}</dd></div>}
            {Object.entries(item.technical).map(([key, value]) => <div key={key}><dt>{technicalLabels[key] ?? key}</dt><dd>{value}{key === 'focalLength' && !value.includes('mm') ? ' mm' : ''}</dd></div>)}
          </dl>
          {item.approximateGps && <p className="lightbox__privacy">Position affichée volontairement à une précision approximative.</p>}
          {item.originalUrl && <a className="button button--accent lightbox__download" href={assetUrl(item.originalUrl)} download target="_blank" rel="noreferrer">Télécharger l’original <span aria-hidden="true">↓</span></a>}
        </aside>
      </div>
      <p className="lightbox__help">Utilisez ← → pour naviguer, Échap pour fermer. Sur mobile, balayez l’image.</p>
    </div>
  )
}
