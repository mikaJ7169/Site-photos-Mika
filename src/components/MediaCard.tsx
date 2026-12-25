import { useEffect, useRef, useState } from 'react'
import type { MediaItem } from '../types'
import { assetUrl, sourceSet } from '../lib/assets'
import { editorialTitle, formatDate, formatDuration, unknownPlace } from '../lib/media'

interface MediaCardProps {
  item: MediaItem
  onOpen: (id: string, trigger?: HTMLElement) => void
  priority?: boolean
  compact?: boolean
  layout?: { width: number; height: number }
}

export function MediaCard({ item, onOpen, priority = false, compact = false, layout }: MediaCardProps) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const duration = formatDuration(item.duration)
  const title = editorialTitle(item)
  const ratio = item.width && item.height ? `${item.width} / ${item.height}` : item.type === 'video' ? '16 / 9' : '4 / 3'
  const date = item.date ? formatDate(item) : null
  const place = item.location.label === unknownPlace ? null : item.location.label
  const caption = [date, place].filter(Boolean).join(' · ') || `${item.format}${item.width && item.height ? ` · ${item.width} × ${item.height}` : ''}`
  const canPreview = item.type === 'video' && Boolean(item.derivatives.playback)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (previewing) void video.play().catch(() => setPreviewing(false))
    else {
      video.pause()
      video.currentTime = 0
    }
  }, [previewing])

  function startPreview() {
    if (canPreview && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPreviewing(true)
  }

  return (
    <article className={`media-card${compact ? ' media-card--compact' : ''}`} style={layout ? { width: layout.width } : undefined} data-flip-id={item.id}>
      <button type="button" className="media-card__button" onClick={(event) => onOpen(item.id, event.currentTarget)} onMouseEnter={startPreview} onMouseLeave={() => setPreviewing(false)} onFocus={startPreview} onBlur={() => setPreviewing(false)} aria-label={`Ouvrir ${title}, ${item.type === 'photo' ? 'photographie' : 'vidéo'}`}>
        <div className={`media-card__visual${loaded ? ' is-loaded' : ''}`} style={layout ? { height: layout.height } : { aspectRatio: ratio }}>
          <div className="media-card__skeleton" aria-hidden="true" />
          {!failed ? <img src={assetUrl(item.derivatives.thumbnail)} srcSet={item.derivatives.sources.length ? sourceSet(item.derivatives.sources) : undefined} sizes="(max-width: 640px) 46vw, (max-width: 1100px) 45vw, 24vw" alt={title} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} /> : <div className="media-card__error" role="status"><span>Image indisponible</span><small>Le média reste accessible dans la visionneuse.</small></div>}
          {previewing && item.derivatives.playback && <video ref={videoRef} className="media-card__preview" src={assetUrl(item.derivatives.playback)} poster={assetUrl(item.derivatives.poster ?? item.derivatives.thumbnail)} muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} onError={() => setPreviewing(false)} />}
          <span className="media-card__corners" aria-hidden="true" />
          {item.type === 'video' && !previewing && <span className="media-card__play" aria-hidden="true">▶</span>}
          {previewing && <span className="media-card__mute">Aperçu muet</span>}
          {duration && <span className="media-card__duration">{duration}</span>}
          <span className="media-card__open" aria-hidden="true">↗</span>
        </div>
        <div className="media-card__caption"><h3>{title}</h3><p>{caption}</p>{!compact && <span className="media-card__format">{item.format}</span>}</div>
      </button>
    </article>
  )
}
