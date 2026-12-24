import type { MediaFilters, MediaItem, SortMode } from '../types'
import { emptyFilters } from '../types'
import { formatMonth, monthsOf, placeOptionsOf, yearsOf } from '../lib/media'

interface FilterBarProps {
  media: MediaItem[]
  filters: MediaFilters
  sort: SortMode
  resultCount: number
  onFiltersChange: (filters: MediaFilters) => void
  onSortChange: (sort: SortMode) => void
  onSlideshow: () => void
}

export function FilterBar({ media, filters, sort, resultCount, onFiltersChange, onSortChange, onSlideshow }: FilterBarProps) {
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(emptyFilters)
  const months = monthsOf(media, filters.year)
  return (
    <div className="filter-bar">
      <div className="filter-bar__primary">
        <label className="search-field">
          <span className="sr-only">Rechercher dans les médias</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></svg>
          <input type="search" value={filters.query} onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })} placeholder="Rechercher un instant, un lieu…" />
        </label>
        <label className="sort-field"><span>Trier</span><select value={sort} onChange={(event) => onSortChange(event.target.value as SortMode)}><option value="recent">Ajout récent</option><option value="date-desc">Date récente</option><option value="date-asc">Date ancienne</option><option value="place">Lieu</option></select></label>
      </div>
      <div className="filter-bar__secondary">
        <div className="type-filters" role="group" aria-label="Type de média">
          {([['all', 'Tous'], ['photo', 'Photos'], ['video', 'Vidéos']] as const).map(([value, label]) => <button type="button" key={value} className={filters.type === value ? 'is-active' : ''} aria-pressed={filters.type === value} onClick={() => onFiltersChange({ ...filters, type: value })}>{label}</button>)}
        </div>
        <label><span className="sr-only">Filtrer par année</span><select value={filters.year} onChange={(event) => onFiltersChange({ ...filters, year: event.target.value, month: 'all' })}><option value="all">Toutes les dates</option>{yearsOf(media).map((year) => <option key={year} value={year}>{year === 'unknown' ? 'Date inconnue' : year}</option>)}</select></label>
        <label><span className="sr-only">Filtrer par mois</span><select value={filters.month} onChange={(event) => onFiltersChange({ ...filters, month: event.target.value })}><option value="all">Tous les mois</option>{months.map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}</select></label>
        <label><span className="sr-only">Filtrer par lieu</span><select value={filters.place} onChange={(event) => onFiltersChange({ ...filters, place: event.target.value })}><option value="all">Tous les lieux</option>{placeOptionsOf(media).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {hasFilters && <button className="filter-reset" type="button" onClick={() => onFiltersChange(emptyFilters)}>Réinitialiser</button>}
        <button className="slideshow-button" type="button" onClick={onSlideshow} disabled={!media.some((item) => item.type === 'photo')}><span aria-hidden="true">▶</span> Diaporama</button>
      </div>
      <p className="filter-result" aria-live="polite">{String(resultCount).padStart(2, '0')} résultat{resultCount > 1 ? 's' : ''}</p>
    </div>
  )
}
