import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import type { Example, ExampleCounters } from '@/generated/types'

const getExampleCounters = vi.fn()
const likeExample = vi.fn()
const unlikeExample = vi.fn()
const recordExampleInstall = vi.fn()

const ex: Example = {
  id: 'a',
  title: 'A',
  path: 'a',
  shortDescription: 's',
  sourceRepo: 'operaton/examples'
}

async function setup(counters: ExampleCounters | { reject: unknown }) {
  vi.resetModules()
  vi.doMock('@/generated/api', () => ({
    getExampleCounters,
    likeExample,
    unlikeExample,
    recordExampleInstall
  }))
  if ('reject' in counters) getExampleCounters.mockRejectedValue(counters.reject)
  else getExampleCounters.mockResolvedValue(counters)
  const mod = await import('../useExampleCounters')
  const api = mod.useExampleCounters()
  await flushPromises()
  return { ...mod, api }
}

const ok: ExampleCounters = {
  available: true,
  counters: { 'operaton/examples/a': { likes: 4, downloads: 10 } }
}

describe('useExampleCounters', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('fetches once and exposes counts', async () => {
    const { api, useExampleCounters } = await setup(ok)
    useExampleCounters()
    expect(getExampleCounters).toHaveBeenCalledTimes(1)
    expect(api.available.value).toBe(true)
    expect(api.countsFor(ex)).toEqual({ likes: 4, downloads: 10 })
  })

  it('treats a missing entry as unknown (null) while available', async () => {
    const { api } = await setup({ available: true, counters: {} })
    expect(api.countsFor(ex)).toBeNull()
  })

  it('recordInstall does nothing when counters are unavailable', async () => {
    const { api } = await setup({ available: false, counters: {} })
    await api.recordInstall(ex)
    expect(recordExampleInstall).not.toHaveBeenCalled()
    expect(api.error.value).toBeNull()
  })

  it('returns null when unavailable', async () => {
    const { api } = await setup({ available: false, counters: {} })
    expect(api.countsFor(ex)).toBeNull()
  })

  it('surfaces fetch failure in error and returns null counts', async () => {
    const { api } = await setup({ reject: { type: 't', title: 'Boom', status: 500 } })
    expect(api.error.value?.title).toBe('Boom')
    expect(api.available.value).toBe(false)
    expect(api.countsFor(ex)).toBeNull()
  })

  it('wraps a network error into a problem', async () => {
    const { api } = await setup({ reject: new TypeError('Failed to fetch') })
    expect(api.error.value?.detail).toBe('Failed to fetch')
  })

  it('like is optimistic, persisted and not repeated', async () => {
    likeExample.mockResolvedValue(undefined)
    const { api } = await setup(ok)
    const p = api.like(ex)
    expect(api.isLiked(ex)).toBe(true)
    expect(api.countsFor(ex)?.likes).toBe(5)
    await p
    await api.like(ex)
    expect(likeExample).toHaveBeenCalledTimes(1)
    expect(likeExample).toHaveBeenCalledWith('operaton', 'examples', 'a')
    expect(api.countsFor(ex)?.likes).toBe(5)
    expect(JSON.parse(localStorage.getItem('operaton-starter.liked') as string)).toEqual([
      'operaton/examples/a'
    ])
  })

  it('reverts like and sets error on failure', async () => {
    likeExample.mockRejectedValue({ type: 't', title: 'Nope', status: 503 })
    const { api } = await setup(ok)
    await api.like(ex)
    expect(api.isLiked(ex)).toBe(false)
    expect(api.countsFor(ex)?.likes).toBe(4)
    expect(api.error.value?.title).toBe('Nope')
    expect(JSON.parse(localStorage.getItem('operaton-starter.liked') as string)).toEqual([])
  })

  it('unlike is optimistic and persisted; toggleLike switches between both', async () => {
    likeExample.mockResolvedValue(undefined)
    unlikeExample.mockResolvedValue(undefined)
    const { api } = await setup(ok)
    await api.toggleLike(ex)
    expect(api.isLiked(ex)).toBe(true)
    expect(api.countsFor(ex)?.likes).toBe(5)
    const p = api.toggleLike(ex)
    expect(api.isLiked(ex)).toBe(false)
    expect(api.countsFor(ex)?.likes).toBe(4)
    await p
    expect(unlikeExample).toHaveBeenCalledWith('operaton', 'examples', 'a')
    expect(JSON.parse(localStorage.getItem('operaton-starter.liked') as string)).toEqual([])
    await api.unlike(ex)
    expect(unlikeExample).toHaveBeenCalledTimes(1)
    await api.toggleLike(ex)
    expect(likeExample).toHaveBeenCalledTimes(2)
    expect(api.countsFor(ex)?.likes).toBe(5)
  })

  it('ignores a second click while a like is in flight, so a failed like reverts cleanly', async () => {
    let reject: (e: unknown) => void = () => {}
    likeExample.mockReturnValue(new Promise((_, r) => (reject = r)))
    unlikeExample.mockResolvedValue(undefined)
    const { api } = await setup(ok)
    const first = api.toggleLike(ex)
    await api.toggleLike(ex)
    expect(unlikeExample).not.toHaveBeenCalled()
    expect(api.isLiked(ex)).toBe(true)
    reject({ type: 't', title: 'Nope', status: 503 })
    await first
    expect(api.isLiked(ex)).toBe(false)
    expect(api.countsFor(ex)?.likes).toBe(4)
    await api.toggleLike(ex)
    expect(likeExample).toHaveBeenCalledTimes(2)
  })

  it('reverts unlike and sets error on failure', async () => {
    localStorage.setItem('operaton-starter.liked', JSON.stringify(['operaton/examples/a']))
    unlikeExample.mockRejectedValue({ type: 't', title: 'Gone', status: 503 })
    const { api } = await setup(ok)
    await api.unlike(ex)
    expect(api.isLiked(ex)).toBe(true)
    expect(api.countsFor(ex)?.likes).toBe(4)
    expect(api.error.value?.title).toBe('Gone')
    expect(JSON.parse(localStorage.getItem('operaton-starter.liked') as string)).toEqual([
      'operaton/examples/a'
    ])
  })

  it('like is disabled when counters are unavailable', async () => {
    const { api } = await setup({ available: false, counters: {} })
    await api.like(ex)
    expect(likeExample).not.toHaveBeenCalled()
    expect(api.isLiked(ex)).toBe(false)
  })

  it('keeps working when localStorage throws', async () => {
    likeExample.mockResolvedValue(undefined)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    const { api } = await setup(ok)
    await api.like(ex)
    expect(api.isLiked(ex)).toBe(true)
    expect(console.warn).toHaveBeenCalled()
  })

  it('restores liked entries from localStorage', async () => {
    localStorage.setItem('operaton-starter.liked', JSON.stringify(['operaton/examples/a']))
    const { api } = await setup(ok)
    expect(api.isLiked(ex)).toBe(true)
  })

  it('bumpDownload increments locally; recordInstall calls API then bumps', async () => {
    recordExampleInstall.mockResolvedValue(undefined)
    const { api } = await setup(ok)
    api.bumpDownload(ex)
    expect(api.countsFor(ex)?.downloads).toBe(11)
    await api.recordInstall(ex)
    expect(recordExampleInstall).toHaveBeenCalledWith('operaton', 'examples', 'a')
    expect(api.countsFor(ex)?.downloads).toBe(12)
  })

  it('recordInstall failure sets error and does not bump', async () => {
    recordExampleInstall.mockRejectedValue({ type: 't', title: 'Fail', status: 404 })
    const { api } = await setup(ok)
    await api.recordInstall(ex)
    expect(api.countsFor(ex)?.downloads).toBe(10)
    expect(api.error.value?.title).toBe('Fail')
  })

  it('formatCount abbreviates thousands', async () => {
    const { formatCount } = await setup(ok)
    expect(formatCount(999)).toBe('999')
    expect(formatCount(2100)).toBe('2.1k')
    expect(formatCount(1000)).toBe('1k')
    expect(formatCount(15300)).toBe('15.3k')
    expect(formatCount(1_200_000)).toBe('1.2M')
  })
})
