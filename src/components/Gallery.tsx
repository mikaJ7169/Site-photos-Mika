import type { MediaItem } from '../types'
import { MediaCard } from './MediaCard'

interface GalleryProps {
  items: MediaItem[]
  onOpen: (id: string) => void
}

export function Gallery({ items, onOpen }: GalleryProps) {
  return <div className="masonry">{items.map((item, index) => <MediaCard key={item.id} item={item} onOpen={onOpen} priority={index < 3} />)}</div>
}
