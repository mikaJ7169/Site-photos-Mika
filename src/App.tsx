import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { MediaFilters, SortMode, ViewMode } from './types'
import { emptyFilters } from './types'
import { fetchManifest } from './lib/manifest'
import { filterMedia, sortMedia, unknownPlace } from './lib/media'
import { MOTION, useAnimatedSwap, usePresence } from './lib/motion'
import { Header } from './components/Header'
import { Hero } from './components/Hero'
import { FilterBar } from './components/FilterBar'
import { Gallery } from './components/Gallery'
import { Timeline } from './components/Timeline'
import { Places } from './components/Places'
import { Lightbox } from './components/Lightbox'
import { UploadStudio } from './components/UploadStudio'

const MapView = lazy(() => import('./components/MapView'))

const views: { id: ViewMode; label: string }[] = [
  { id: 'gallery', label: 'Galerie éditoriale' },
  { id: 'timeline', label: 'Chronologie' },
  { id: 'places', label: 'Par lieux' },
  { id: 'map', label: 'Carte' },
]

function scrollToExplorer() {
  window.requestAnimationFrame(() => document.getElementById('explorer')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }))
}

export default function App() {
  const [manifest, setManifest] = useState<Awaited<ReturnType<typeof fetchManifest>> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState<ViewMode>('gallery')
  const [filters, setFilters] = useState<MediaFilters>(emptyFilters)
  const [sort, setSort] = useState<SortMode>('recent')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [slideshowRequested, setSlideshowRequested] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(() => new URLSearchParams(window.location.search).has('upload') || window.location.hash === '#studio')
  const [lightboxRequest, setLightboxRequest] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    fetchManifest(controller.signal).then(setManifest).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError(reason instanceof Error ? reason.message : 'Impossible de charger la collection.')
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [attempt])

  const allMedia = useMemo(() => sortMedia(manifest?.media ?? [], 'recent'), [manifest])
  const filteredMedia = useMemo(() => sortMedia(filterMedia(allMedia, filters), sort), [allMedia, filters, sort])
  const featured = allMedia.find((item) => item.type === 'photo' && item.width && item.height && item.width > item.height) ?? allMedia[0] ?? null
  const photoCount = allMedia.filter((item) => item.type === 'photo').length
  const videoCount = allMedia.length - photoCount
  const placeCount = new Set(allMedia.map((item) => item.location.label).filter((label) => label !== unknownPlace)).size
  const viewerItems = selectedId && filteredMedia.some((item) => item.id === selectedId) ? filteredMedia : allMedia
  const selectedIndex = viewerItems.findIndex((item) => item.id === selectedId)
  const lightboxOpen = Boolean(selectedId && selectedIndex >= 0) && lightboxRequest
  const lightboxPresence = usePresence(lightboxOpen, MOTION.sharedExit, () => {
    setSelectedId(null)
    setSlideshowRequested(false)
    setLightboxRequest(false)
  })
  const uploadPresence = usePresence(uploadOpen, MOTION.panelExit, () => setUploadOpen(false))
  const viewSignature = `${loading ? 'loading' : error ? 'error' : !filteredMedia.length ? 'empty' : view}`
  const viewTransition = useAnimatedSwap<string, HTMLDivElement>(viewSignature)

  function rememberOrigin(id: string, trigger?: HTMLElement) {
    const card = trigger ?? [...document.querySelectorAll<HTMLElement>('[data-flip-id]')].find((node) => node.dataset.flipId === id) ?? undefined
    const visual = card?.querySelector<HTMLElement>('.media-card__visual') ?? card
    if (!visual) return
    const rect = visual.getBoundingClientRect()
    sessionStorage.setItem('focal:origin', JSON.stringify({ id, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } }))
  }

  function closeLightbox() {
    if (selectedId) rememberOrigin(selectedId)
    setLightboxRequest(false)
  }

  function navigate(nextView: ViewMode) {
    setView(nextView)
    closeLightbox()
    scrollToExplorer()
  }

  function quickAccess(nextView: ViewMode, type: 'all' | 'photo' | 'video' = 'all') {
    setFilters({ ...emptyFilters, type })
    navigate(nextView)
  }

  function openMedia(id: string, trigger?: HTMLElement) {
    if (lightboxRequest && !lightboxPresence.exiting && selectedId && selectedIndex >= 0) {
      setSelectedId(id)
      return
    }
    setSlideshowRequested(false)
    setSelectedId(id)
    setLightboxRequest(true)
    rememberOrigin(id, trigger)
  }

  function startSlideshow() {
    const firstPhoto = filteredMedia.find((item) => item.type === 'photo')
    if (!firstPhoto) return
    setSlideshowRequested(true)
    setSelectedId(firstPhoto.id)
    setLightboxRequest(true)
    sessionStorage.removeItem('focal:origin')
  }

  function changeFilters(nextFilters: MediaFilters) {
    setFilters(nextFilters)
    closeLightbox()
  }

  function closeUpload() {
    setUploadOpen(false)
    const url = new URL(window.location.href)
    url.searchParams.delete('upload')
    url.hash = ''
    window.history.replaceState({}, '', url)
  }

  return (
    <>
      <a className="skip-link" href="#explorer">Aller à la collection</a>
      <Header view={view} onHome={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })} onNavigate={navigate} onAddMedia={() => setUploadOpen(true)} />
      <main>
        <Hero featured={featured} photoCount={photoCount} videoCount={videoCount} placeCount={placeCount} onOpen={openMedia} onQuickAccess={quickAccess} />
        <section className="explorer" id="explorer" aria-labelledby="explorer-title">
          <header className="section-heading"><div><p className="eyebrow"><span /> Collection d’instants & de territoires</p><h2 id="explorer-title">Explorer les archives</h2></div><p>Une interface, quatre façons de retrouver<br />les images et leurs histoires.</p></header>
          <nav className="view-tabs" aria-label="Mode de présentation">{views.map((item, index) => <button type="button" aria-pressed={view === item.id} key={item.id} className={view === item.id ? 'is-active' : ''} onClick={() => navigate(item.id)}><span>0{index + 1}</span>{item.label}</button>)}</nav>
          <FilterBar media={allMedia} filters={filters} sort={sort} resultCount={filteredMedia.length} onFiltersChange={changeFilters} onSortChange={setSort} onSlideshow={startSlideshow} />
          <div className={`view-panel is-${viewTransition.phase}`} ref={viewTransition.ref}>
            {viewTransition.current === 'loading' ? <div className="loading-grid" aria-label="Chargement de la collection">{[1, 2, 3, 4, 5, 6].map((item) => <div className="loading-card" key={item}><span /><i /><i /></div>)}</div> : viewTransition.current === 'error' ? <div className="state-message" role="alert"><span>Erreur de chargement</span><h3>La collection est momentanément inaccessible.</h3><p>{error}</p><button className="button button--accent" type="button" onClick={() => setAttempt((value) => value + 1)}>Réessayer</button></div> : viewTransition.current === 'empty' ? <div className="state-message"><span>Fin des résultats</span><h3>{allMedia.length ? 'Aucun média ne correspond à ces filtres.' : 'Les premières archives sont en cours de préparation.'}</h3><p>{allMedia.length ? 'Modifiez ou réinitialisez les filtres pour retrouver la collection.' : 'Revenez bientôt pour découvrir les prochaines publications.'}</p>{allMedia.length > 0 && <button className="button button--ghost" type="button" onClick={() => changeFilters(emptyFilters)}>Réinitialiser les filtres</button>}</div> : viewTransition.current === 'gallery' ? <Gallery items={filteredMedia} onOpen={openMedia} /> : viewTransition.current === 'timeline' ? <Timeline items={filteredMedia} onOpen={openMedia} /> : viewTransition.current === 'places' ? <Places items={filteredMedia} onOpen={openMedia} /> : <Suspense fallback={<div className="map-loading" role="status">Chargement de la carte…</div>}><MapView items={filteredMedia} onOpen={openMedia} /></Suspense>}
          </div>
        </section>
      </main>
      <footer className="site-footer"><div className="brand brand--footer"><span className="brand__name">FOCAL</span><span className="brand__slash">/</span><span className="brand__author">Mika Juge</span></div><p>Photographies & vidéos · Site statique</p><p>Médias optimisés pour le web · Originaux préservés</p><a href="#explorer">Retour à la collection ↑</a></footer>
      {lightboxPresence.visible && selectedId && selectedIndex >= 0 && <Lightbox items={viewerItems} index={selectedIndex} onClose={closeLightbox} onIndexChange={(index) => setSelectedId(viewerItems[index].id)} initialPlaying={slideshowRequested} exiting={lightboxPresence.exiting} />}
      {uploadPresence.visible && <UploadStudio onClose={() => { if (!uploadPresence.exiting) closeUpload() }} exiting={uploadPresence.exiting} />}
    </>
  )
}
