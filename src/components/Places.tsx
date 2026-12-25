import type { MediaItem, MediaLocation } from '../types'
import { unknownPlace } from '../lib/media'
import { MediaCard } from './MediaCard'

interface PlacesProps {
  items: MediaItem[]
  onOpen: (id: string, trigger?: HTMLElement) => void
}

function placeKey(location: MediaLocation, level: 'country' | 'region' | 'city') {
  return location[level] ?? (level === 'country' ? unknownPlace : level === 'region' ? 'Région non renseignée' : 'Ville non renseignée')
}

export function Places({ items, onOpen }: PlacesProps) {
  const countries = new Map<string, MediaItem[]>()
  for (const item of items) {
    const key = placeKey(item.location, 'country')
    countries.set(key, [...(countries.get(key) ?? []), item])
  }
  return (
    <div className="places">
      {[...countries.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr')).map(([country, countryItems]) => {
        const regions = new Map<string, MediaItem[]>()
        for (const item of countryItems) {
          const key = placeKey(item.location, 'region')
          regions.set(key, [...(regions.get(key) ?? []), item])
        }
        return <section className="place-country" key={country}><header><span>Pays</span><h2>{country}</h2><small>{String(countryItems.length).padStart(2, '0')}</small></header>{[...regions.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr')).map(([region, regionItems]) => {
          const cities = new Map<string, MediaItem[]>()
          for (const item of regionItems) {
            const key = placeKey(item.location, 'city')
            cities.set(key, [...(cities.get(key) ?? []), item])
          }
          return <section className="place-region" key={region}><h3>{region}</h3>{[...cities.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr')).map(([city, cityItems]) => <section className="place-city" key={city}><h4>{city}<span>{cityItems.length}</span></h4><div className="timeline__grid">{cityItems.map((item) => <MediaCard key={item.id} item={item} onOpen={onOpen} compact />)}</div></section>)}</section>
        })}</section>
      })}
    </div>
  )
}
