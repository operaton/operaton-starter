import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import type { Example } from '@/generated/types'

const recordInstall = vi.fn().mockResolvedValue(undefined)
vi.mock('@/features/examples/useExampleCounters', () => ({
  useExampleCounters: () => ({ recordInstall })
}))

import InstallCard from '../detail/InstallCard.vue'

const writeText = vi.fn()
function entry(extra: Partial<Example>): Example {
  return {
    id: 'kafka',
    title: 'Kafka',
    path: 'kafka',
    shortDescription: 's',
    sourceRepo: 'op/ext',
    kind: 'connector',
    ...extra
  }
}
function mountCard(e: Example, build: 'maven' | 'gradle-groovy' | 'gradle-kotlin' = 'maven') {
  return mount(InstallCard, {
    props: { entry: e, build, 'onUpdate:build': () => {} }
  })
}

describe('InstallCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    writeText.mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })

  it('renders Maven snippets per build system and labels the region', () => {
    const e = entry({ coordinates: [{ type: 'maven', name: 'io.x:kafka', version: '1.0' }] })
    const w = mountCard(e, 'gradle-kotlin')
    expect(w.get('[data-testid="snippet"]').text()).toBe('implementation("io.x:kafka:1.0")')
    const section = w.get('section')
    const heading = w.get('h2')
    expect(section.attributes('aria-labelledby')).toBe(heading.attributes('id'))
    expect(heading.text()).toBe('Add the dependency')
    expect(w.get('fieldset legend').text()).toBe('Build system')
    expect(w.findAll('input[type="radio"]')).toHaveLength(3)
    expect(w.get('pre').attributes('tabindex')).toBe('0')
  })

  it('shows non-Maven coordinates without a build selector', () => {
    const w = mountCard(entry({ coordinates: [{ type: 'npm', name: 'pkg', version: '2' }] }))
    expect(w.find('fieldset').exists()).toBe(false)
    expect(w.get('[data-testid="snippet"]').text()).toBe('npm install pkg@2')
  })

  it('without coordinates shows the get-the-example text and the repo link safely', () => {
    const w = mountCard(entry({ kind: 'example', sourceRepoUrl: 'https://github.com/op/ext' }))
    expect(w.get('h2').text()).toBe('Get the example')
    const a = w.get('[data-testid="get-example"] a')
    expect(a.attributes('href')).toBe('https://github.com/op/ext')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
    expect(w.find('[data-testid="snippet"]').exists()).toBe(false)
    expect(
      mountCard(entry({ kind: 'example' }))
        .find('a')
        .exists()
    ).toBe(false)
  })

  it('copy records an install for non-examples and announces via a status region', async () => {
    const e = entry({ coordinates: [{ type: 'maven', name: 'io.x:kafka', version: '1.0' }] })
    const w = mountCard(e)
    await w.get('[data-testid="copy-snippet"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledOnce()
    expect(recordInstall).toHaveBeenCalledWith(e)
    expect(w.get('[data-testid="copy-snippet"]').text()).toBe('Copied')
    expect(w.get('[role="status"]').text()).toBe('Copied to the clipboard')
  })

  it('does not record an install for examples', async () => {
    const w = mountCard(
      entry({ kind: 'example', coordinates: [{ type: 'maven', name: 'io.x:demo' }] })
    )
    await w.get('[data-testid="copy-snippet"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledOnce()
    expect(recordInstall).not.toHaveBeenCalled()
  })

  it('a failed copy shows an alert and records nothing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeText.mockRejectedValue(new Error('denied'))
    const w = mountCard(
      entry({ coordinates: [{ type: 'maven', name: 'io.x:kafka', version: '1' }] })
    )
    await w.get('[data-testid="copy-snippet"]').trigger('click')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toContain("Couldn't copy")
    expect(w.get('[data-testid="copy-snippet"]').text()).toBe('Copy')
    expect(recordInstall).not.toHaveBeenCalled()
  })
})
