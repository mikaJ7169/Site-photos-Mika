export interface JustifiedMedia {
  id: string
  type: 'photo' | 'video'
  width: number | null
  height: number | null
}

export interface JustifiedEntry<T> {
  item: T
  width: number
  height: number
}

function aspectRatio(item: JustifiedMedia) {
  if (!item.width || !item.height) return item.type === 'video' ? 16 / 9 : 4 / 3
  return item.width / item.height
}

export function computeJustifiedRows<T extends JustifiedMedia>(items: T[], containerWidth: number, targetHeight = 320, gap = 16, maxItemsPerRow = Number.POSITIVE_INFINITY): JustifiedEntry<T>[][] {
  if (containerWidth <= 0 || targetHeight <= 0) return []
  const rows: JustifiedEntry<T>[][] = []
  let current: T[] = []
  let aspectSum = 0

  function rowHeight() {
    return (containerWidth - gap * Math.max(0, current.length - 1)) / aspectSum
  }

  function pushRow(height: number) {
    rows.push(current.map((item) => ({ item, width: aspectRatio(item) * height, height })))
  }

  for (const item of items) {
    current.push(item)
    aspectSum += aspectRatio(item)
    const naturalWidth = aspectSum * targetHeight + gap * (current.length - 1)
    if (naturalWidth >= containerWidth || current.length >= maxItemsPerRow) {
      pushRow(rowHeight())
      current = []
      aspectSum = 0
    }
  }
  if (current.length) pushRow(targetHeight)
  return rows
}
