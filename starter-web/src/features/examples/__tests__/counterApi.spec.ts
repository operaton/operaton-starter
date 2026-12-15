import { describe, it, expect, vi, afterEach } from 'vitest'
import { likeExample, recordExampleInstall, unlikeExample } from '@/generated/api'

describe('counter POSTs', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['like', likeExample],
    ['unlike', unlikeExample],
    ['install', recordExampleInstall]
  ])('%s sends X-Starter-Client: web', async (name, fn) => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 202 })
    vi.stubGlobal('fetch', fetchMock)
    await fn('o', 'r', 'id')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain(`/api/v1/examples/o/r/id/${name}`)
    expect(init.method).toBe('POST')
    expect(init.headers['X-Starter-Client']).toBe('web')
  })
})
