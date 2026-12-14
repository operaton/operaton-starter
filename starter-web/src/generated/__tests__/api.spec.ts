import { describe, it, expect, vi, afterEach } from 'vitest'
import { stripNulls, getMetadata, getExampleCounters } from '../api'

describe('stripNulls', () => {
  const cases: Array<[string, unknown, unknown]> = [
    ['flat null property', { a: 1, b: null }, { a: 1 }],
    ['nested object', { a: { b: null, c: { d: null, e: 'x' } } }, { a: { c: { e: 'x' } } }],
    ['objects inside arrays', [{ a: null, b: 1 }, { c: null }], [{ b: 1 }, {}]],
    ['arrays inside objects', { l: [{ x: null }], m: [] }, { l: [{}], m: [] }],
    [
      'keeps 0, empty string and false',
      { n: 0, s: '', f: false, z: null },
      { n: 0, s: '', f: false }
    ],
    ['keeps falsy values in nested arrays', { a: [0, '', false] }, { a: [0, '', false] }],
    ['keeps null array elements', { a: [null, 1] }, { a: [null, 1] }],
    ['primitives pass through', 5, 5],
    ['top-level null stays null', null, null],
    [
      'server coordinate',
      { type: 'maven', name: 'n', label: null, version: '0.1.0' },
      { type: 'maven', name: 'n', version: '0.1.0' }
    ]
  ]
  it.each(cases)('%s', (_name, input, expected) => {
    expect(stripNulls(input)).toEqual(expected)
  })
  it('does not mutate its input', () => {
    const input = { a: null, b: { c: null } }
    stripNulls(input)
    expect(input).toEqual({ a: null, b: { c: null } })
  })
})

describe('response parsing', () => {
  afterEach(() => vi.restoreAllMocks())
  const respond = (body: unknown) =>
    vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }))

  it('getMetadata strips nulls', async () => {
    respond({
      projectTypes: [],
      buildSystems: [],
      globalOptions: {},
      examples: [{ id: 'a', javaVersion: null }]
    })
    const m = await getMetadata()
    expect(m.examples![0]).toEqual({ id: 'a' })
  })
  it('getExampleCounters strips nulls and keeps zero counts', async () => {
    respond({
      available: true,
      refreshedAt: null,
      counters: { 'o/r/a': { likes: 0, downloads: 0 } }
    })
    expect(await getExampleCounters()).toEqual({
      available: true,
      counters: { 'o/r/a': { likes: 0, downloads: 0 } }
    })
  })
  it('still throws the ProblemDetail on an error response', async () => {
    const problem = { type: 'about:blank', title: 'Boom', status: 500 }
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(problem), { status: 500 })
    )
    await expect(getMetadata()).rejects.toEqual(problem)
  })
})
