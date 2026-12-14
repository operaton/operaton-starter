import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import type { Metadata, ProblemDetail } from '@/generated/types'

const getMetadata = vi.fn()
const meta = { projectTypes: [], buildSystems: [], globalOptions: {} } as unknown as Metadata

async function load() {
  vi.resetModules()
  vi.doMock('@/generated/api', () => ({ getMetadata }))
  return (await import('../useMetadata')).useMetadata
}

describe('useMetadata', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fetches once for any number of callers and shares the refs', async () => {
    getMetadata.mockResolvedValue(meta)
    const useMetadata = await load()
    const a = useMetadata()
    const b = useMetadata()
    expect(a.isLoading.value).toBe(true)
    await flushPromises()
    expect(getMetadata).toHaveBeenCalledTimes(1)
    expect(a.data).toBe(b.data)
    expect(a.data.value).toEqual(meta)
    expect(a.isLoading.value).toBe(false)
    expect(a.error.value).toBeNull()
    useMetadata()
    expect(getMetadata).toHaveBeenCalledTimes(1)
  })

  it('surfaces the problem detail and reload() retries', async () => {
    const problem: ProblemDetail = { type: 'about:blank', title: 'Boom', status: 500 }
    getMetadata.mockRejectedValueOnce(problem)
    const useMetadata = await load()
    const m = useMetadata()
    await flushPromises()
    expect(m.error.value).toEqual(problem)
    expect(m.data.value).toBeNull()
    expect(m.isLoading.value).toBe(false)

    getMetadata.mockResolvedValueOnce(meta)
    const pending = m.reload()
    expect(m.isLoading.value).toBe(true)
    await pending
    expect(getMetadata).toHaveBeenCalledTimes(2)
    expect(m.error.value).toBeNull()
    expect(m.data.value).toEqual(meta)
  })
})
