import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem } from '../types'
import { computeJustifiedRows } from '../lib/justified'
import { useFlip } from '../lib/motion'
import { MediaCard } from './MediaCard'

interface GalleryProps {
  items: MediaItem[]
  onOpen: (id: string, trigger?: HTMLElement) => void
}

export function Gallery({ items, onOpen }: GalleryProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const justified = width >= 900
  const signature = `${justified}:${width}:${items.map((item) => item.id).join(',')}`
  useFlip(containerRef, signature, width === 0)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const rows = useMemo(() => justified ? computeJustifiedRows(items, width, 360, 22, 4) : [], [items, width, justified])

  if (justified) {
    return <div ref={containerRef} className="gallery-justified">{rows.map((row, rowIndex) => <div className="gallery-row" key={row.map((entry) => entry.item.id).join('-')} style={{ gap: 22 }}>{row.map((entry, index) => <MediaCard key={entry.item.id} item={entry.item} onOpen={onOpen} priority={rowIndex === 0 && index < 2} layout={{ width: entry.width, height: entry.height }} />)}</div>)}</div>
  }

  return <div ref={containerRef} className="masonry">{items.map((item, index) => <MediaCard key={item.id} item={item} onOpen={onOpen} priority={index < 2} />)}</div>
}
