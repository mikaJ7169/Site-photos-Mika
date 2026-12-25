import type { MediaItem } from '../types'
import { formatDate, formatMonth } from '../lib/media'
import { MediaCard } from './MediaCard'

interface TimelineProps {
  items: MediaItem[]
  onOpen: (id: string, trigger?: HTMLElement) => void
}

export function Timeline({ items, onOpen }: TimelineProps) {
  const dated = items.filter((item) => item.date)
  const unknown = items.filter((item) => !item.date)
  const years = new Map<string, MediaItem[]>()
  for (const item of dated) {
    const year = item.date!.slice(0, 4)
    years.set(year, [...(years.get(year) ?? []), item])
  }
  return (
    <div className="timeline">
      {[...years.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, yearItems]) => {
        const months = new Map<string, MediaItem[]>()
        for (const item of yearItems) {
          const month = item.date!.slice(0, 7)
          months.set(month, [...(months.get(month) ?? []), item])
        }
        return <section className="timeline__year" key={year}><header><span>Année</span><h2>{year}</h2><small>{String(yearItems.length).padStart(2, '0')} médias</small></header><div className="timeline__year-content">{[...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, monthItems]) => {
          const days = new Map<string, MediaItem[]>()
          for (const item of monthItems) {
            const day = item.date!
            days.set(day, [...(days.get(day) ?? []), item])
          }
          return <section className="timeline__month" key={month}><h3>{formatMonth(month)}</h3>{[...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, dayItems]) => <section className="timeline__day" key={day}><h4><time dateTime={day}>{formatDate(dayItems[0])}</time><span>{String(dayItems.length).padStart(2, '0')}</span></h4><div className="timeline__grid">{dayItems.map((item) => <MediaCard key={item.id} item={item} onOpen={onOpen} compact />)}</div></section>)}</section>
        })}</div></section>
      })}
      {unknown.length > 0 && <section className="timeline__year timeline__unknown"><header><span>Classement automatique</span><h2>Date inconnue</h2><small>{String(unknown.length).padStart(2, '0')} médias</small></header><div className="timeline__grid">{unknown.map((item) => <MediaCard key={item.id} item={item} onOpen={onOpen} compact />)}</div></section>}
    </div>
  )
}
