import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { useCopy } from '../detail/useCopy'

function setup() {
  let api!: ReturnType<typeof useCopy>
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useCopy()
        return () => null
      }
    })
  )
  return { api, wrapper }
}

describe('useCopy', () => {
  const writeText = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    writeText.mockReset()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('copies, marks the key copied and resets after 1.5s', async () => {
    writeText.mockResolvedValue(undefined)
    const { api } = setup()
    expect(await api.copy('k', 'text')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('text')
    expect(api.copied.value).toBe('k')
    expect(api.failed.value).toBeNull()
    vi.advanceTimersByTime(1499)
    expect(api.copied.value).toBe('k')
    vi.advanceTimersByTime(2)
    expect(api.copied.value).toBeNull()
  })

  it('a second copy restarts the reset timer', async () => {
    writeText.mockResolvedValue(undefined)
    const { api } = setup()
    await api.copy('a', 'x')
    vi.advanceTimersByTime(1000)
    await api.copy('b', 'y')
    vi.advanceTimersByTime(1000)
    expect(api.copied.value).toBe('b')
    vi.advanceTimersByTime(600)
    expect(api.copied.value).toBeNull()
  })

  it('reports failure loudly: returns false, sets failed, clears copied, warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeText.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'))
    const { api } = setup()
    await api.copy('a', 'x')
    expect(await api.copy('b', 'y')).toBe(false)
    expect(api.failed.value).toBe('b')
    expect(api.copied.value).toBeNull()
    expect(warn).toHaveBeenCalled()
    writeText.mockResolvedValue(undefined)
    await api.copy('b', 'y')
    expect(api.failed.value).toBeNull()
  })

  it('fails (not throws) when the clipboard API is missing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const { api } = setup()
    expect(await api.copy('k', 'x')).toBe(false)
    expect(api.failed.value).toBe('k')
  })

  it('clears the pending timer on unmount', async () => {
    writeText.mockResolvedValue(undefined)
    const { api, wrapper } = setup()
    await api.copy('k', 'x')
    wrapper.unmount()
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
  })
})
