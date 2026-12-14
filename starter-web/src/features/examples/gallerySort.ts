import type { Example } from '@/generated/types'
import type { ExampleCounter } from '@/generated/types'

export type SortKey = 'downloads' | 'likes' | 'updated'

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'downloads', label: 'Most downloaded' },
  { key: 'likes', label: 'Most liked' },
  { key: 'updated', label: 'Recently updated' }
]

const SORT_STORAGE_KEY = 'operaton-starter.gallery-sort'

export function readStoredSort(): SortKey | null {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY)
    return SORT_OPTIONS.some((o) => o.key === raw) ? (raw as SortKey) : null
  } catch (e) {
    console.warn('Could not read the gallery sort from localStorage', e)
    return null
  }
}

export function storeSort(key: SortKey): void {
  try {
    localStorage.setItem(SORT_STORAGE_KEY, key)
  } catch (e) {
    console.warn('Could not persist the gallery sort to localStorage', e)
  }
}

function time(example: Example): number | null {
  if (!example.lastUpdated) return null
  const t = Date.parse(example.lastUpdated)
  return Number.isNaN(t) ? null : t
}

function byUpdated(a: Example, b: Example): number {
  const ta = time(a)
  const tb = time(b)
  if (ta === null && tb === null) return 0
  if (ta === null) return 1
  if (tb === null) return -1
  return tb - ta
}

/** Stable sort; ties fall back to most recently updated, missing dates last. */
export function sortExamples(
  examples: Example[],
  key: SortKey,
  countsFor: (e: Example) => ExampleCounter | null
): Example[] {
  const copy = [...examples]
  if (key === 'updated') return copy.sort(byUpdated)
  const metric = (e: Example): number => countsFor(e)?.[key] ?? 0
  return copy.sort((a, b) => metric(b) - metric(a) || byUpdated(a, b))
}
