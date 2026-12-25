import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import type { LayerGroup, Map as LeafletMap } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { MediaItem } from '../types'

interface MapViewProps {
  items: MediaItem[]
  onOpen: (id: string, trigger?: HTMLElement) => void
}

export default function MapView({ items, onOpen }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)
  const onOpenRef = useRef(onOpen)
  onOpenRef.current = onOpen
  const located = useMemo(() => items.filter((item) => item.approximateGps), [items])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, { worldCopyJump: true, scrollWheelZoom: false }).setView([24, 0], 2)
    L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    layerRef.current?.removeFrom(map)
    const group = L.layerGroup().addTo(map)
    layerRef.current = group
    const points: [number, number][] = []
    for (const item of located) {
      if (!item.approximateGps) continue
      const point: [number, number] = [item.approximateGps.latitude, item.approximateGps.longitude]
      points.push(point)
      const icon = L.divIcon({ className: 'map-marker-wrapper', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] })
      const marker = L.marker(point, { icon, keyboard: true, title: item.title, alt: `Ouvrir ${item.title}` })
      const tooltip = document.createElement('span')
      tooltip.textContent = `${item.title} — ${item.location.label}`
      marker.bindTooltip(tooltip)
      marker.on('click', () => onOpenRef.current(item.id))
      marker.addTo(group)
    }
    if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [45, 45], maxZoom: 5 })
    window.setTimeout(() => map.invalidateSize(), 0)
  }, [located])

  return (
    <section className="map-view" aria-label="Carte des médias géolocalisés">
      <div ref={containerRef} className="map-view__canvas" role="region" aria-label="Carte interactive. Les marqueurs sont accessibles au clavier." />
      <div className="map-view__legend"><span>{String(located.length).padStart(2, '0')}</span><p>média{located.length > 1 ? 's' : ''} géolocalisé{located.length > 1 ? 's' : ''}<small>Positions volontairement approximatives</small></p></div>
      {!located.length && <p className="map-view__empty">Aucun média géolocalisé ne correspond à ces filtres.</p>}
    </section>
  )
}
