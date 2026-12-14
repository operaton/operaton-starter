import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Example } from '@/generated/types'

const downloadExample = vi.fn()
vi.mock('@/generated/api', () => ({ downloadExample: (...a: unknown[]) => downloadExample(...a) }))

import { useExampleDownload, downloadKey } from '../useExampleDownload'

const ex = (sourceRepo: string | undefined, id = 'kafka'): Example => ({
  id,
  title: id,
  path: id,
  shortDescription: 's',
  ...(sourceRepo ? { sourceRepo } : {})
})

describe('useExampleDownload', () => {
  beforeEach(() => {
    downloadExample.mockReset()
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    )
    HTMLAnchorElement.prototype.click = vi.fn()
  })

  it('keys by sourceRepo and id', () => {
    expect(downloadKey(ex('a/b'))).toBe('a/b/kafka')
  })

  it('does not mix the status of the same id in two repositories', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    downloadExample.mockRejectedValue(new Error('boom'))
    const { getStatus, download, retry } = useExampleDownload()
    const a = ex('org/one')
    const b = ex('org/two')
    await download(a)
    expect(getStatus(a)).toEqual({ state: 'error', error: 'boom' })
    expect(getStatus(b)).toEqual({ state: 'idle' })
    retry(a)
    expect(getStatus(a)).toEqual({ state: 'idle' })
  })

  it('downloads from the right repository and reports success', async () => {
    downloadExample.mockResolvedValue(new Blob(['z']))
    const { getStatus, download } = useExampleDownload()
    const a = ex('org/one')
    await download(a)
    expect(downloadExample).toHaveBeenCalledWith('org', 'one', 'kafka')
    expect(getStatus(a).state).toBe('success')
    expect(getStatus(ex('org/two')).state).toBe('idle')
  })

  it('fails visibly for an entry without a source repository', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { getStatus, download } = useExampleDownload()
    const e = ex(undefined)
    await download(e)
    expect(downloadExample).not.toHaveBeenCalled()
    expect(getStatus(e).error).toContain('no source repository')
  })
})
