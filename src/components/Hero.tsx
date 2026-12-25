import type { MediaItem, MediaType, ViewMode } from '../types'
import { assetUrl } from '../lib/assets'
import { formatDate } from '../lib/media'

interface HeroProps {
  featured: MediaItem | null
  photoCount: number
  videoCount: number
  placeCount: number
  onOpen: (id: string, trigger?: HTMLElement) => void
  onQuickAccess: (view: ViewMode, type?: 'all' | MediaType) => void
}

export function Hero({ featured, photoCount, videoCount, placeCount, onOpen, onQuickAccess }: HeroProps) {
  const background = featured ? featured.type === 'photo' ? featured.derivatives.full ?? featured.derivatives.thumbnail : featured.derivatives.poster ?? featured.derivatives.thumbnail : null
  return (
    <section className="hero" aria-labelledby="hero-title">
      {background && <img className="hero__background" src={assetUrl(background)} alt="" loading="eager" fetchPriority="high" />}
      <div className="hero__shade" aria-hidden="true" />
      <div className="hero__frame" aria-hidden="true"><span>50 MM</span><span>F / 1.8</span><span>RAW + VIDEO</span></div>
      <div className="hero__content">
        <p className="eyebrow"><span /> Photographies & vidéos · Archives visuelles</p>
        <h1 id="hero-title"><span>FOCAL</span><small>/ Mika Juge</small></h1>
        <p className="hero__intro">Des territoires, des visages et des instants.<br />Une collection sensible, composée par la lumière.</p>
        <div className="hero__actions">
          {featured && <button className="button button--accent" type="button" onClick={(event) => onOpen(featured.id, event.currentTarget)}>Voir le média à la une <span aria-hidden="true">↗</span></button>}
          <button className="button button--ghost" type="button" onClick={() => onQuickAccess('gallery')}>Explorer la collection <span aria-hidden="true">↓</span></button>
        </div>
      </div>
      <div className="hero__footer">
        <div className="hero__stats" aria-label="Contenu de la collection">
          <span><strong>{String(photoCount).padStart(2, '0')}</strong> photographies</span>
          <span><strong>{String(videoCount).padStart(2, '0')}</strong> vidéos</span>
          <span><strong>{String(placeCount).padStart(2, '0')}</strong> lieux</span>
        </div>
        {featured && <button className="hero__featured" type="button" onClick={(event) => onOpen(featured.id, event.currentTarget)}><span>À la une</span><strong>{featured.title}</strong><small>{formatDate(featured)} · {featured.location.label}</small></button>}
      </div>
      <nav className="quick-nav" aria-label="Accès rapide">
        <button type="button" onClick={() => onQuickAccess('gallery', 'photo')}>Photographies <span>01</span></button>
        <button type="button" onClick={() => onQuickAccess('gallery', 'video')}>Vidéos <span>02</span></button>
        <button type="button" onClick={() => onQuickAccess('timeline')}>Dates <span>03</span></button>
        <button type="button" onClick={() => onQuickAccess('places')}>Lieux <span>04</span></button>
      </nav>
    </section>
  )
}
