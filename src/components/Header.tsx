import type { ViewMode } from '../types'

interface HeaderProps {
  view: ViewMode
  onHome: () => void
  onNavigate: (view: ViewMode) => void
  onAddMedia: () => void
}

const navigation: { id: ViewMode; label: string; index: string }[] = [
  { id: 'gallery', label: 'Galerie', index: '01' },
  { id: 'timeline', label: 'Chronologie', index: '02' },
  { id: 'places', label: 'Lieux', index: '03' },
  { id: 'map', label: 'Carte', index: '04' },
]

export function Header({ view, onHome, onNavigate, onAddMedia }: HeaderProps) {
  return (
    <header className="site-header">
      <button className="brand" type="button" onClick={onHome} aria-label="FOCAL, Mika Juge — revenir à l’accueil">
        <span className="brand__aperture" aria-hidden="true"><i /></span>
        <span className="brand__name">FOCAL</span>
        <span className="brand__slash" aria-hidden="true">/</span>
        <span className="brand__author">Mika Juge</span>
      </button>
      <nav className="main-nav" aria-label="Navigation principale">
        {navigation.map((item) => (
          <button type="button" key={item.id} className={view === item.id ? 'is-active' : ''} aria-current={view === item.id ? 'page' : undefined} onClick={() => onNavigate(item.id)}>
            <span aria-hidden="true">{item.index}</span>{item.label}
          </button>
        ))}
      </nav>
      <button className="header__add" type="button" onClick={onAddMedia} aria-label="Ajouter des photos ou des vidéos"><span aria-hidden="true">＋</span><span>Ajouter</span></button>
    </header>
  )
}
