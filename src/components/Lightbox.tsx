import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TouchEvent } from 'react'
import type { MediaItem } from '../types'
import { assetUrl, sourceSet } from '../lib/assets'
import { editorialTitle, formatDate, formatDuration, orientationLabel, unknownPlace } from '../lib/media'
import { MOTION, prefersReducedMotion, useAnimatedSwap } from '../lib/motion'

interface LightboxProps {
  items: MediaItem[]
  index: number
  onClose: () => void
  onIndexChange: (index: number) => void
  initialPlaying?: boolean
  exiting?: boolean
}

interface Origin {
  id: string
  rect: { x: number; y: number; width: number; height: number }
}

function nextPhotoIndex(items: MediaItem[], index: number) {
  for (let offset = 1; offset <= items.length; offset += 1) {
    const candidate = (index + offset) % items.length
    if (items[candidate].type === 'photo') return candidate
  }
  return -1
}

function readOrigin(id: string): Origin | null {
  try {
    const value = JSON.parse(sessionStorage.getItem('focal:origin') ?? 'null') as Origin | null
    return value?.id === id ? value : null
  } catch {
    return null
  }
}

const technicalLabels: Record<string, string> = {
  camera: 'Appareil',
  lens: 'Objectif',
  iso: 'ISO',
  focalLength: 'Focale',
  aperture: 'Ouverture',
  exposure: 'Exposition',
}

export function Lightbox({ items, index, onClose, onIndexChange, initialPlaying = false, exiting = false }: LightboxProps) {
  const item = items[index]
  const containerRef = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const infoButtonRef = useRef<HTMLButtonElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const activeThumbRef = useRef<HTMLButtonElement>(null)
  const previousIndexRef = useRef(index)
  const sharedAnimationRef = useRef<Animation | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const sharedOriginIdRef = useRef(item?.id)
  sharedOriginIdRef.current = item?.id
  const [direction, setDirection] = useState<1 | -1>(1)
  const [playing, setPlaying] = useState(initialPlaying)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [failedId, setFailedId] = useState<string | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [infoRequested, setInfoRequested] = useState(false)
  const [infoVisible, setInfoVisible] = useState(false)
  const infoExitTimer = useRef(0)
  const mediaTransition = useAnimatedSwap(item?.id ?? '', MOTION.micro, MOTION.viewEnter, 'x', direction)
  const hasPhotos = items.some((media) => media.type === 'photo')

  const closeInfo = useCallback(() => {
    window.clearTimeout(infoExitTimer.current)
    setInfoRequested(false)
    infoButtonRef.current?.focus()
    if (prefersReducedMotion()) {
      setInfoVisible(false)
      return
    }
    infoExitTimer.current = window.setTimeout(() => setInfoVisible(false), MOTION.panelExit)
  }, [])

  const goPrevious = useCallback(() => {
    setPlaying(false)
    setDirection(-1)
    onIndexChange((index - 1 + items.length) % items.length)
  }, [index, items.length, onIndexChange])
  const goNext = useCallback(() => {
    setPlaying(false)
    setDirection(1)
    onIndexChange((index + 1) % items.length)
  }, [index, items.length, onIndexChange])

  // Capture avant tout déplacement du focus, y compris sous StrictMode.
  // Le montage et le démontage sont différés par usePresence dans App.
  useLayoutEffect(() => {
    returnFocusRef.current = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    containerRef.current?.focus()
    return () => {
      window.clearTimeout(infoExitTimer.current)
      sharedAnimationRef.current?.cancel()
      document.body.style.overflow = previousOverflow
      const target = returnFocusRef.current
      if (target?.isConnected) target.focus({ preventScroll: true })
    }
  }, [])

  useLayoutEffect(() => {
    if (exiting) {
      const target = returnFocusRef.current
      if (target?.isConnected) target.focus({ preventScroll: true })
    } else if (document.activeElement !== containerRef.current && !containerRef.current?.contains(document.activeElement)) {
      containerRef.current?.focus({ preventScroll: true })
    }
  }, [exiting])

  useLayoutEffect(() => {
    const container = containerRef.current
    const media = mediaRef.current
    if (!container || !media) return
    const origin = readOrigin(sharedOriginIdRef.current ?? '')
    const phase = exiting ? 'exit' : 'enter'
    const delay = exiting ? 0 : 40
    let frame = 0

    const animateShared = () => {
      if (prefersReducedMotion() || !origin || typeof media.animate !== 'function') return
      const previous = sharedAnimationRef.current
      const interrupted = previous ? { opacity: getComputedStyle(media).opacity, transform: getComputedStyle(media).transform } : null
      previous?.cancel()
      sharedAnimationRef.current = null
      const target = media.getBoundingClientRect()
      if (!target.width || !target.height) return
      const originTransform = `translate(${origin.rect.x - target.x}px, ${origin.rect.y - target.y}px) scale(${origin.rect.width / target.width}, ${origin.rect.height / target.height})`
      const from = interrupted ?? {
        opacity: phase === 'enter' ? '.35' : '1',
        transform: phase === 'enter' ? originTransform : 'translate(0, 0) scale(1, 1)',
      }
      const to = phase === 'enter'
        ? { opacity: '1', transform: 'translate(0, 0) scale(1, 1)' }
        : { opacity: '0', transform: originTransform }
      const animation = media.animate([
        { ...from, transformOrigin: 'top left' },
        { ...to, transformOrigin: 'top left' },
      ], {
        duration: phase === 'enter' ? MOTION.shared : MOTION.sharedExit,
        delay: motionDelay(delay),
        easing: phase === 'enter' ? MOTION.easeOut : MOTION.easeIn,
        fill: 'both',
      })
      sharedAnimationRef.current = animation
      animation.onfinish = () => {
        if (sharedAnimationRef.current !== animation) return
        sharedAnimationRef.current = null
        if (phase === 'enter') animation.cancel()
      }
    }
    frame = window.requestAnimationFrame(animateShared)
    return () => {
      window.cancelAnimationFrame(frame)
      // Le cleanup de phase conserve l’animation : animateShared capture ses
      // styles interpolés avant de l’interrompre. Seul le démontage l’annule.
    }
  }, [exiting]) // Géométrie d'ouverture/fermeture uniquement, pas de chaque média.

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (exiting) {
        event.preventDefault()
        return
      }
      if (event.key === 'Escape') {
        if (infoRequested || infoVisible) closeInfo()
        else onClose()
      }
      if (event.key === 'ArrowLeft') goPrevious()
      if (event.key === 'ArrowRight') goNext()
      if (event.key === 'Tab') {
        const focusable = [...(containerRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], video[controls], [tabindex="0"]') ?? [])].filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
        if (!focusable.length) return
        const first = focusable[0]
        const last = focusable.at(-1)!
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
  }, [closeInfo, exiting, goNext, goPrevious, infoRequested, infoVisible, onClose])

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  useEffect(() => {
    if (!playing || item.type !== 'photo' || exiting) return
    const timer = window.setTimeout(() => {
      const next = nextPhotoIndex(items, index)
      if (next >= 0) {
        setDirection(1)
        onIndexChange(next)
      }
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [playing, item.type, items, index, onIndexChange, exiting])

  useEffect(() => {
    if (index !== previousIndexRef.current) {
      previousIndexRef.current = index
      if (infoRequested || infoVisible) closeInfo()
    }
  }, [index, closeInfo, infoRequested, infoVisible])

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest', inline: 'center' })
  }, [index])

  function setInfo(open: boolean) {
    window.clearTimeout(infoExitTimer.current)
    setInfoRequested(open)
    setInfoVisible(open)
    if (!open) infoButtonRef.current?.focus()
  }

  if (!item) return null
  const currentItem = items.find((media) => media.id === mediaTransition.current) ?? item
  const title = editorialTitle(currentItem)
  const image = currentItem.type === 'photo' ? currentItem.derivatives.full ?? currentItem.derivatives.sources.at(-1)?.src ?? currentItem.derivatives.thumbnail : ''
  const backdrop = currentItem.type === 'photo' ? image : currentItem.derivatives.poster ?? currentItem.derivatives.thumbnail
  const loaded = loadedId === currentItem.id
  const failed = failedId === currentItem.id
  const duration = formatDuration(currentItem.duration)
  const orientation = orientationLabel(currentItem.orientation)
  const hasPlace = currentItem.location.label !== unknownPlace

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
      if (next >= 0) goToIndex(next)
    }
    setPlaying(true)
  }

  function goToIndex(nextIndex: number) {
    setPlaying(false)
    const nextDirection = nextIndex >= index ? 1 : -1
    setDirection(nextDirection)
    onIndexChange(nextIndex)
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
    <div className={`lightbox lightbox--immersive is-${exiting ? 'exiting' : 'entering'}`} ref={containerRef} role="dialog" aria-modal="true" aria-labelledby="lightbox-title" aria-hidden={exiting || undefined} tabIndex={-1}>
      <img className="lightbox__backdrop" key={`backdrop-${currentItem.id}`} src={assetUrl(backdrop)} alt="" aria-hidden="true" />
      <header className="lightbox__header">
        <div><span className="lightbox__counter">{String(items.findIndex((media) => media.id === currentItem.id) + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span><span className="lightbox__type">{currentItem.type === 'photo' ? 'Photographie' : 'Vidéo'} · {currentItem.format}</span><h2 id="lightbox-title" className="sr-only">{title}</h2></div>
        <div className="lightbox__tools">
          <button ref={infoButtonRef} type="button" aria-expanded={infoVisible} aria-controls="lightbox-info" aria-label={infoVisible ? 'Masquer les informations' : 'Afficher les informations'} onClick={() => infoRequested ? closeInfo() : setInfo(true)}><span aria-hidden="true">i</span><span>Infos</span></button>
          {hasPhotos && <button type="button" aria-pressed={playing} aria-label={playing ? 'Mettre le diaporama en pause' : 'Lancer le diaporama'} onClick={toggleSlideshow}><span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span><span>{playing ? 'Pause' : 'Diaporama'}</span></button>}
          <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Quitter le plein écran' : 'Afficher en plein écran'}><span aria-hidden="true">⛶</span><span>Plein écran</span></button>
          <button type="button" onClick={onClose} disabled={exiting} aria-label="Fermer la visionneuse"><span aria-hidden="true">×</span><span>Fermer</span></button>
        </div>
      </header>
      <div className="lightbox__body">
        {items.length > 1 && <button className="lightbox__arrow lightbox__arrow--previous" type="button" disabled={exiting} onClick={goPrevious} aria-label="Média précédent">←</button>}
        <div className="lightbox__stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div className={`lightbox__media is-${mediaTransition.phase}`} ref={(node) => { mediaRef.current = node; mediaTransition.ref.current = node }} data-media-id={currentItem.id}>
            <div className={`lightbox__media-content${loaded || currentItem.type === 'video' ? ' is-loaded' : ''}`}>
              {!loaded && !failed && currentItem.type === 'photo' && <div className="lightbox__loader" role="status"><span />Chargement haute définition</div>}
              {currentItem.type === 'photo' ? !failed ? <img src={assetUrl(image)} srcSet={currentItem.derivatives.sources.length ? sourceSet(currentItem.derivatives.sources) : undefined} sizes="100vw" alt={title} onLoad={() => setLoadedId(currentItem.id)} onError={() => setFailedId(currentItem.id)} /> : <p className="lightbox__error" role="alert">Cette image ne peut pas être affichée. Vous pouvez essayer de télécharger l’original.</p> : failed ? <p className="lightbox__error" role="alert">La lecture de cette vidéo a échoué.</p> : currentItem.derivatives.playback ? <video src={assetUrl(currentItem.derivatives.playback)} poster={assetUrl(currentItem.derivatives.poster ?? currentItem.derivatives.thumbnail)} controls preload="metadata" playsInline aria-label={`Lecture de ${title}`} onError={() => setFailedId(currentItem.id)} /> : <p className="lightbox__error" role="alert">Aucune version navigateur de cette vidéo n’est disponible.</p>}
            </div>
          </div>
        </div>
        {items.length > 1 && <button className="lightbox__arrow lightbox__arrow--next" type="button" disabled={exiting} onClick={goNext} aria-label="Média suivant">→</button>}
        {infoVisible && <aside className={`lightbox__info is-${infoRequested && !exiting ? 'entering' : 'exiting'}`} id="lightbox-info" aria-hidden={!infoRequested || exiting || undefined}>
          <button className="lightbox__info-close" type="button" tabIndex={infoRequested && !exiting ? 0 : -1} onClick={closeInfo} aria-label="Fermer les informations">×</button>
          <p className="eyebrow"><span /> À propos de ce média</p>
          <h3>{title}</h3>
          {currentItem.description && <p className="lightbox__description">{currentItem.description}</p>}
          {hasPlace && <p className="lightbox__location">{item.location.label}</p>}
          <dl className="lightbox__metadata">
            {currentItem.date && <div><dt>Date</dt><dd>{formatDate(currentItem, true)}</dd></div>}
            {currentItem.width && currentItem.height && <div><dt>Dimensions</dt><dd>{currentItem.width} × {currentItem.height} px</dd></div>}
            {duration && <div><dt>Durée</dt><dd>{duration}</dd></div>}
            {orientation && <div><dt>Orientation</dt><dd>{orientation}</dd></div>}
            {Object.entries(currentItem.technical).map(([key, value]) => <div key={key}><dt>{technicalLabels[key] ?? key}</dt><dd>{value}{key === 'focalLength' && !value.includes('mm') ? ' mm' : ''}</dd></div>)}
          </dl>
          {!currentItem.date && !hasPlace && <p className="lightbox__no-meta">Date et position non renseignées.</p>}
          {currentItem.approximateGps && <p className="lightbox__privacy">Position affichée volontairement à une précision approximative.</p>}
          {currentItem.originalUrl && <a className="button button--accent lightbox__download" tabIndex={infoRequested && !exiting ? 0 : -1} href={assetUrl(currentItem.originalUrl)} download target="_blank" rel="noreferrer">Télécharger l’original <span aria-hidden="true">↓</span></a>}
        </aside>}
      </div>
      <div className="lightbox__bottom">
        <div className="lightbox__filmstrip" role="group" aria-label="Tous les médias">
          {items.map((media, mediaIndex) => <button ref={mediaIndex === index ? activeThumbRef : undefined} type="button" key={media.id} disabled={exiting} className={mediaIndex === index ? 'is-active' : ''} aria-current={mediaIndex === index ? 'true' : undefined} aria-label={`Afficher ${editorialTitle(media)}, média ${mediaIndex + 1}`} onClick={() => goToIndex(mediaIndex)}><img src={assetUrl(media.derivatives.thumbnail)} alt="" loading="lazy" /><span>{String(mediaIndex + 1).padStart(2, '0')}</span>{media.type === 'video' && <i aria-hidden="true">▶</i>}</button>)}
        </div>
        <p className="lightbox__help">← → pour naviguer · Échap pour fermer · Balayez sur mobile</p>
      </div>
    </div>
  )
}

function motionDelay(delay: number) {
  return prefersReducedMotion() ? 0 : delay
}
