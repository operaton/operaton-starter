import { describe, it, expect } from 'vitest'
import { sortExamples } from '../gallerySort'
import type { Example } from '@/generated/types'

const mk = (id: string, lastUpdated?: string): Example => ({
  id,
  title: id,
  path: id,
  shortDescription: '',
  sourceRepo: 'o/r',
  lastUpdated
})
const a = mk('a', '2024-01-01')
const b = mk('b', '2025-01-01')
const c = mk('c')
const counts: Record<string, { likes: number; downloads: number }> = {
  a: { likes: 1, downloads: 9 },
  b: { likes: 5, downloads: 2 },
  c: { likes: 5, downloads: 2 }
}
const countsFor = (e: Example) => counts[e.id] ?? null

describe('sortExamples', () => {
  it('sorts by downloads desc', () => {
    expect(sortExamples([b, c, a], 'downloads', countsFor).map((e) => e.id)).toEqual([
      'a',
      'b',
      'c'
    ])
  })
  it('sorts by likes desc, ties by recency, undated last', () => {
    expect(sortExamples([a, c, b], 'likes', countsFor).map((e) => e.id)).toEqual(['b', 'c', 'a'])
  })
  it('sorts by updated desc with missing dates last', () => {
    expect(sortExamples([c, a, b], 'updated', countsFor).map((e) => e.id)).toEqual(['b', 'a', 'c'])
  })
  it('does not mutate input and tolerates null counts', () => {
    const input = [a, b]
    sortExamples(input, 'likes', () => null)
    expect(input).toEqual([a, b])
  })
})
