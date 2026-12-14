import { describe, it, expect } from 'vitest'
import type { Example, ExampleCounter } from '@/generated/types'
import {
  connectorTags,
  countByKind,
  detailPathOf,
  mosaicLogos,
  popularPills,
  rankEntries
} from '../home/homeData'

function ex(id: string, extra: Partial<Example> = {}): Example {
  return { id, title: id, path: id, shortDescription: 's', sourceRepo: 'op/ext', ...extra }
}

describe('rankEntries', () => {
  const a = ex('a', { lastUpdated: '2026-01-01' })
  const b = ex('b', { lastUpdated: '2026-03-01' })
  const c = ex('c')
  it('falls back to newest-first when no entry has counters, missing dates last', () => {
    expect(rankEntries([c, a, b], () => null).map((e) => e.id)).toEqual(['b', 'a', 'c'])
  })
  it('sorts by downloads when at least one entry has counters; unknown counts as 0', () => {
    const counts: Record<string, ExampleCounter> = {
      a: { likes: 0, downloads: 5 },
      c: { likes: 0, downloads: 9 }
    }
    const result = rankEntries([a, b, c], (e) => counts[e.id] ?? null)
    expect(result.map((e) => e.id)).toEqual(['c', 'a', 'b'])
  })
  it('does not mutate its input and handles empty input', () => {
    const input = [c, a, b]
    rankEntries(input, () => null)
    expect(input.map((e) => e.id)).toEqual(['c', 'a', 'b'])
    expect(rankEntries([], () => null)).toEqual([])
  })
})

describe('countByKind', () => {
  it('counts a missing kind as example', () => {
    const list = [ex('a'), ex('b', { kind: 'example' }), ex('c', { kind: 'connector' })]
    expect(countByKind(list, 'example')).toBe(2)
    expect(countByKind(list, 'connector')).toBe(1)
    expect(countByKind(list, 'plugin')).toBe(0)
  })
})

describe('detailPathOf', () => {
  it('builds the catalog detail path, or null without a repo', () => {
    expect(detailPathOf(ex('kafka'))).toBe('/catalog/op/ext/kafka')
    expect(detailPathOf(ex('kafka', { sourceRepo: undefined }))).toBeNull()
  })
})

describe('popularPills', () => {
  it('skips entries without a logo, dedupes by logo and respects the limit', () => {
    const ranked = [
      ex('kafka'),
      ex('no-logo-here-xyz'),
      ex('kafka-two', { integrations: ['kafka'] }),
      ex('s3'),
      ex('redis'),
      ex('mongodb')
    ]
    const pills = popularPills(ranked, 3)
    expect(pills.map((p) => p.entry.id)).toEqual(['kafka', 's3', 'redis'])
    expect(pills).toHaveLength(3)
    expect(new Set(pills.map((p) => p.logo.slug)).size).toBe(3)
    expect(pills[0]!.path).toBe('/catalog/op/ext/kafka')
  })
  it('is empty for an empty list', () => {
    expect(popularPills([])).toEqual([])
  })
})

describe('mosaicLogos', () => {
  it('orders by frequency, counting a technology once per entry, then by slug', () => {
    const entries = [
      ex('kafka', { integrations: ['kafka', 'kafka'] }),
      ex('a', { integrations: ['kafka'] }),
      ex('b', { integrations: ['redis'] }),
      ex('c', { integrations: ['mongodb'] })
    ]
    const slugs = mosaicLogos(entries).map((i) => i.slug)
    expect(slugs[0]).toBe('apachekafka')
    expect(slugs.slice(1)).toEqual(['mongodb', 'redis'])
  })
  it('honours the limit and is empty without logos', () => {
    expect(mosaicLogos([ex('zzz-nothing')])).toEqual([])
    const entries = [ex('kafka'), ex('s3'), ex('redis')]
    expect(mosaicLogos(entries, 2)).toHaveLength(2)
  })
})

describe('connectorTags', () => {
  it('adds the first integration, else the first bpmn concept, else only the kind', () => {
    expect(
      connectorTags(ex('a', { integrations: ['kafka', 's3'], bpmnConcepts: ['x'] }), 'Connector')
    ).toEqual(['Connector', 'kafka'])
    expect(connectorTags(ex('a', { bpmnConcepts: ['timer'] }), 'Plugin')).toEqual([
      'Plugin',
      'timer'
    ])
    expect(connectorTags(ex('a'), 'Example')).toEqual(['Example'])
    expect(connectorTags(ex('a', { integrations: [] }), 'Example')).toEqual(['Example'])
  })
})
