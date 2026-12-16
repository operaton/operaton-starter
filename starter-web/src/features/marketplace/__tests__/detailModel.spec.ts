import { describe, it, expect } from 'vitest'
import type { Example } from '@/generated/types'
import {
  compatibilityRows,
  examplesUsing,
  formatTechnologies,
  formatVersionRange,
  findEntry,
  oftenUsedTogether,
  sameEntry
} from '../detail/detailModel'

function ex(id: string, extra: Partial<Example> = {}): Example {
  return { id, title: id, path: id, shortDescription: 's', sourceRepo: 'op/ext', ...extra }
}

describe('findEntry', () => {
  const list = [
    ex('kafka'),
    ex('kafka', { sourceRepo: 'other/repo' }),
    ex('s3', { sourceRepo: 'o/r' })
  ]
  it('matches id and sourceRepo together', () => {
    expect(findEntry(list, 'other', 'repo', 'kafka')).toBe(list[1])
    expect(findEntry(list, 'op', 'ext', 'kafka')).toBe(list[0])
    expect(findEntry(list, 'o', 'r', 's3')).toBe(list[2])
  })
  it('is undefined for wrong repo, wrong id, entries without a repo, and empty list', () => {
    expect(findEntry(list, 'op', 'ext', 's3')).toBeUndefined()
    expect(findEntry(list, 'op', 'nope', 'kafka')).toBeUndefined()
    expect(findEntry([ex('x', { sourceRepo: undefined })], '', '', 'x')).toBeUndefined()
    expect(findEntry([], 'op', 'ext', 'kafka')).toBeUndefined()
  })
})

describe('sameEntry', () => {
  it('compares id and repo', () => {
    expect(sameEntry(ex('a'), ex('a'))).toBe(true)
    expect(sameEntry(ex('a'), ex('a', { sourceRepo: 'x/y' }))).toBe(false)
    expect(sameEntry(ex('a'), ex('b'))).toBe(false)
  })
})

describe('examplesUsing', () => {
  const kafka = ex('kafka', { kind: 'connector' })
  it('is empty for an example entry', () => {
    expect(examplesUsing(ex('demo'), [ex('other', { integrations: ['demo'] })])).toEqual([])
  })
  it('finds examples by shared integration or id token, excluding non-examples and itself', () => {
    const byInt = ex('a', { integrations: ['kafka'] })
    const byToken = ex('order-kafka-demo')
    const unrelated = ex('b', { integrations: ['s3'] })
    const notExample = ex('c', { kind: 'plugin', integrations: ['kafka'] })
    const result = examplesUsing(kafka, [byInt, byToken, unrelated, notExample, kafka])
    expect(result).toEqual([byInt, byToken])
  })
  it('does not match a substring of an id token', () => {
    expect(examplesUsing(kafka, [ex('kafkaesque')])).toEqual([])
  })
  it('honours the limit', () => {
    const many = Array.from({ length: 8 }, (_, i) => ex(`e${i}`, { integrations: ['kafka'] }))
    expect(examplesUsing(kafka, many)).toHaveLength(4)
    expect(examplesUsing(kafka, many, 2)).toHaveLength(2)
  })
})

describe('oftenUsedTogether', () => {
  const entry = ex('kafka', { integrations: ['kafka'] })
  it('ranks co-occurring integrations by count then name, excluding own keys', () => {
    const all = [
      entry,
      ex('a', { integrations: ['kafka', 's3', 'redis'] }),
      ex('b', { integrations: ['kafka', 's3'] }),
      ex('c', { integrations: ['redis', 'zzz-unknown'] }),
      ex('d', { integrations: ['unrelated', 'mongodb'] })
    ]
    const keys = oftenUsedTogether(entry, all).map((i) => i.key)
    expect(keys).toEqual(['s3', 'redis'])
  })
  it('uses the logo title as label and the raw key when no logo exists', () => {
    const all = [ex('a', { integrations: ['kafka', 's3', 'no-such-logo'] })]
    const items = oftenUsedTogether(entry, all)
    const s3 = items.find((i) => i.key === 's3')!
    expect(s3.icon).toBeDefined()
    expect(s3.label).toBe(s3.icon!.title)
    const unknown = items.find((i) => i.key === 'no-such-logo')!
    expect(unknown.icon).toBeUndefined()
    expect(unknown.label).toBe('no-such-logo')
  })
  it('is empty when nothing co-occurs, and honours the limit', () => {
    expect(oftenUsedTogether(entry, [ex('a', { integrations: ['s3'] })])).toEqual([])
    const wide = ex('w', { integrations: ['kafka', 'a1', 'a2', 'a3'] })
    expect(oftenUsedTogether(entry, [wide], 2)).toHaveLength(2)
  })
})

describe('compatibilityRows', () => {
  it('has no rows for an entry without compatibility data', () => {
    expect(compatibilityRows(ex('a'))).toEqual([])
  })
  it('lists present values in order, skipping empty strings, empty requires and the build system', () => {
    expect(
      compatibilityRows(
        ex('a', {
          operatonVersion: '1.0.0',
          javaVersion: '21',
          runtime: '' as never,
          buildSystem: 'maven',
          requires: ''
        })
      )
    ).toEqual([
      { label: 'Operaton version', value: '1.0.0' },
      { label: 'Java', value: '21' }
    ])
  })
  it('shows the free-form requires string as is', () => {
    expect(compatibilityRows(ex('a', { requires: 'Operaton 2.0, 2.1, 2.2' }))).toEqual([
      { label: 'Requires', value: 'Operaton 2.0, 2.1, 2.2' }
    ])
  })
  it('shows the compatibility list as a range instead of the single operatonVersion', () => {
    expect(
      compatibilityRows(
        ex('a', { operatonVersion: '2.2', operatonVersions: ['2.0', '2.1', '2.2'] })
      )
    ).toEqual([{ label: 'Operaton version', value: '2.0 - 2.2' }])
  })
  it('falls back to operatonVersion for an empty compatibility list', () => {
    expect(compatibilityRows(ex('a', { operatonVersion: '2.2', operatonVersions: [] }))).toEqual([
      { label: 'Operaton version', value: '2.2' }
    ])
  })
  it('shows the adapted technologies as Requires, taking precedence over requires', () => {
    expect(
      compatibilityRows(
        ex('a', {
          requires: 'Operaton 2.0, 2.1, 2.2',
          technologies: [{ name: 'Apache Kafka', version: '3.9' }]
        })
      )
    ).toEqual([{ label: 'Requires', value: 'Apache Kafka 3.9' }])
  })
  it('falls back to requires for an empty technologies list', () => {
    expect(compatibilityRows(ex('a', { requires: 'Java 21+', technologies: [] }))).toEqual([
      { label: 'Requires', value: 'Java 21+' }
    ])
  })
})

describe('formatVersionRange', () => {
  it.each([
    [['2.2'], '2.2'],
    [['2.1', '2.2'], '2.1, 2.2'],
    [['2.0', '2.1', '2.2'], '2.0 - 2.2'],
    [['2.2', '2.0', '2.1'], '2.0 - 2.2'],
    [['2.9', '2.10', '2.8'], '2.8 - 2.10'],
    [['2.2', '2.2'], '2.2'],
    [[], '']
  ])('%j -> %s', (versions, expected) => {
    expect(formatVersionRange(versions)).toBe(expected)
  })
})

describe('formatTechnologies', () => {
  it('joins name and version, and omits a missing version', () => {
    expect(formatTechnologies([{ name: 'Apache Kafka', version: '3.9' }, { name: 'JDBC' }])).toBe(
      'Apache Kafka 3.9, JDBC'
    )
  })
})
