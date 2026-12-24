import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem } from '../types'
import { computeJustifiedRows } from '../lib/justified'
import { MediaCard } from './MediaCard'

interface GalleryProps {
  items: MediaItem[]
  onOpen: (id: string) => void
}

export function Gallery({ items, onOpen }: GalleryProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const rows = useMemo(() => width >= 900 ? computeJustifiedRows(items, width, 330, 18) : [], [items, width])

  if (width >= 900) {
    return <div ref={containerRef} className="gallery-justified">{rows.map((row, rowIndex) => <div className="gallery-row" key={row.map((entry) => entry.item.id).join('-')} style={{ gap: 18 }}>{row.map((entry, index) => <MediaCard key={entry.item.id} item={entry.item} onOpen={onOpen} priority={rowIndex === 0 && index < 3} layout={{ width: entry.width, height: entry.height }} />)}</div>)}</div>
  }

  return <div ref={containerRef} className="masonry">{items.map((item, index) => <MediaCard key={item.id} item={item} onOpen={onOpen} priority={index < 3} />)}</div>
}
