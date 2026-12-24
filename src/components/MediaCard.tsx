import { useState } from 'react'
import type { MediaItem } from '../types'
import { assetUrl, sourceSet } from '../lib/assets'
import { formatDate, formatDuration } from '../lib/media'

interface MediaCardProps {
  item: MediaItem
  onOpen: (id: string) => void
  priority?: boolean
  compact?: boolean
}

export function MediaCard({ item, onOpen, priority = false, compact = false }: MediaCardProps) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const duration = formatDuration(item.duration)
  const ratio = item.width && item.height ? `${item.width} / ${item.height}` : item.type === 'video' ? '16 / 9' : '4 / 3'
  return (
    <article className={`media-card${compact ? ' media-card--compact' : ''}`}>
      <button type="button" className="media-card__button" onClick={() => onOpen(item.id)} aria-label={`Ouvrir ${item.title}, ${item.type === 'photo' ? 'photographie' : 'vidéo'}`}>
        <div className={`media-card__visual${loaded ? ' is-loaded' : ''}`} style={{ aspectRatio: ratio }}>
          <div className="media-card__skeleton" aria-hidden="true" />
          {!failed ? <img src={assetUrl(item.derivatives.thumbnail)} srcSet={item.derivatives.sources.length ? sourceSet(item.derivatives.sources) : undefined} sizes="(max-width: 640px) 92vw, (max-width: 1100px) 45vw, 30vw" alt={item.title} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} /> : <div className="media-card__error" role="status"><span>Image indisponible</span><small>Le média reste accessible dans la visionneuse.</small></div>}
          <span className="media-card__corners" aria-hidden="true" />
          {item.type === 'video' && <span className="media-card__play" aria-hidden="true">▶</span>}
          {duration && <span className="media-card__duration">{duration}</span>}
          <span className="media-card__open" aria-hidden="true">↗</span>
        </div>
        <div className="media-card__caption"><h3>{item.title}</h3><p>{formatDate(item)} <span>·</span> {item.location.label}</p>{!compact && <span className="media-card__format">{item.format}</span>}</div>
      </button>
    </article>
  )
}
