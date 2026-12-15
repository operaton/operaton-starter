import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref } from 'vue'
import type { Example, ExampleCounter, Metadata, ProblemDetail } from '@/generated/types'

const metadata = ref<Metadata | null>(null)
const isLoading = ref(false)
const error = ref<ProblemDetail | null>(null)
const available = ref(true)
let counts: Record<string, ExampleCounter> = {}

const reloadMock = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useMetadata', () => ({
  useMetadata: () => ({ data: metadata, isLoading, error, reload: reloadMock })
}))
vi.mock('@/features/examples/useExampleCounters', () => ({
  formatCount: (n: number) => String(n),
  useExampleCounters: () => ({
    available,
    error: ref(null),
    countsFor: (e: Example) =>
      available.value ? (counts[`${e.sourceRepo}/${e.id}`] ?? null) : null,
    isLiked: () => false,
    like: vi.fn(),
    bumpDownload: vi.fn(),
    recordInstall: vi.fn()
  })
}))
vi.mock('@/features/examples/useExampleDownload', () => ({
  useExampleDownload: () => ({
    getStatus: vi.fn(() => ({ state: 'idle' })),
    download: vi.fn(),
    retry: vi.fn()
  })
}))

import HomeView from '../HomeView.vue'

function entry(id: string, kind: Example['kind'], extra: Partial<Example> = {}): Example {
  return {
    id,
    title: `Title ${id}`,
    kind,
    path: id,
    shortDescription: `About ${id}`,
    sourceRepo: 'operaton/hub',
    ...extra
  }
}

function meta(examples: Example[]): Metadata {
  return {
    projectTypes: [{}, {}, {}],
    buildSystems: [],
    globalOptions: {},
    examples
  } as unknown as Metadata
}

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/catalog', component: { template: '<div/>' } },
    { path: '/catalog/:owner/:repo/:id', component: { template: '<div/>' } },
    { path: '/configure', component: { template: '<div/>' } }
  ]
})

async function mountHome() {
  await router.push('/')
  await router.isReady()
  const w = mount(HomeView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return w
}

const catalog = () => [
  entry('kafka', 'connector', { lastUpdated: '2026-01-01', integrations: ['kafka'] }),
  entry('s3', 'connector', { lastUpdated: '2026-03-01', bpmnConcepts: ['Service task'] }),
  entry('jira', 'connector', { lastUpdated: '2026-02-01' }),
  entry('ex-order', 'example', { lastUpdated: '2026-01-05' }),
  entry('ex-loan', 'example', { lastUpdated: '2026-04-01' }),
  entry('keycloak', 'plugin', { lastUpdated: '2026-01-02' }),
  entry('go', 'client-sdk', { lastUpdated: '2026-01-03' })
]

beforeEach(() => {
  reloadMock.mockClear()
  metadata.value = meta(catalog())
  isLoading.value = false
  error.value = null
  available.value = true
  counts = {}
  document.body.innerHTML = ''
})

describe('HomeView', () => {
  it('renders hero, categories, featured connectors, examples and the scratch strip', async () => {
    const w = await mountHome()
    expect(w.findAll('h1')).toHaveLength(1)
    expect(w.find('h1').text()).toContain('Connect your processes')
    expect(w.find('form[role="search"]').exists()).toBe(true)
    expect(w.text()).toContain('Featured connectors')
    expect(w.text()).toContain('Examples that run as downloaded')
    expect(w.text()).toContain('Starting from scratch?')
    expect(w.findAll('[data-testid="connector-card"]')).toHaveLength(3)
    expect(w.findAll('[data-testid="catalog-card"]')).toHaveLength(2)
    expect(w.find('[data-testid="logo-mosaic"]').attributes('aria-hidden')).toBe('true')
  })

  it('shows live category counts and links', async () => {
    const w = await mountHome()
    const cards = w.findAll('[data-testid="category-card"]')
    const byName = Object.fromEntries(
      cards.map((c) => [
        c
          .text()
          .replace(/\d+ listed/, '')
          .trim(),
        c
      ])
    )
    expect(byName['Connectors']!.text()).toContain('3 listed')
    expect(byName['Engine plugins']!.text()).toContain('1 listed')
    expect(byName['Client SDKs']!.text()).toContain('1 listed')
    expect(byName['Examples']!.text()).toContain('2 listed')
    expect(byName['Project templates']!.text()).toContain('3 listed')
    expect(byName['Connectors']!.attributes('href')).toBe('/catalog?kind=connector')
    expect(byName['Engine plugins']!.attributes('href')).toBe('/catalog?kind=plugin')
    expect(byName['Client SDKs']!.attributes('href')).toBe('/catalog?kind=client-sdk')
    expect(byName['Examples']!.attributes('href')).toBe('/catalog?kind=example')
    expect(byName['Project templates']!.attributes('href')).toBe('/configure')
  })

  it('ranks featured connectors by downloads', async () => {
    counts = {
      'operaton/hub/kafka': { likes: 0, downloads: 5 },
      'operaton/hub/s3': { likes: 0, downloads: 50 },
      'operaton/hub/jira': { likes: 0, downloads: 20 }
    }
    const w = await mountHome()
    const names = w.findAll('[data-testid="connector-card"]').map((c) => c.text())
    expect(names[0]).toContain('Title s3')
    expect(names[1]).toContain('Title jira')
    expect(names[2]).toContain('Title kafka')
  })

  it('has no "Popular:" pills and no marketplace chip, and shows the Operaton logo in the hero', async () => {
    counts = { 'operaton/hub/s3': { likes: 0, downloads: 50 } }
    const w = await mountHome()
    expect(w.text()).not.toContain('Popular:')
    expect(w.find('[data-testid="popular-pill"]').exists()).toBe(false)
    expect(w.text()).not.toContain('The Operaton marketplace')
    const hero = w.get('section[aria-labelledby="home-title"]')
    const logo = hero.get('svg[data-testid="operaton-logo"]')
    expect(logo.attributes('role')).toBe('img')
    expect(logo.attributes('aria-label')).toBe('Operaton')
    expect(logo.attributes('fill')).toBe('currentColor')
    // white on the ink hero, and sized for phones and desktops
    expect(logo.classes()).toEqual(
      expect.arrayContaining(['text-white', 'w-[88px]', 'lg:w-[136px]'])
    )
    expect(hero.classes()).toContain('bg-ink')
  })

  it('falls back to lastUpdated when counters are unavailable and never shows 0', async () => {
    available.value = false
    const w = await mountHome()
    const names = w.findAll('[data-testid="connector-card"]').map((c) => c.text())
    expect(names[0]).toContain('Title s3')
    expect(names[1]).toContain('Title jira')
    expect(names[2]).toContain('Title kafka')
    expect(w.find('[data-testid="categories"]').text()).not.toContain('NaN')
    expect(w.findAll('[data-testid="download-count"]')[0]!.text()).toBe('–')
  })

  it('tags connectors with kind plus first integration or concept', async () => {
    const w = await mountHome()
    const kafka = w
      .findAll('[data-testid="connector-card"]')
      .find((c) => c.text().includes('kafka'))!
    expect(kafka.text()).toContain('Connector')
    expect(kafka.text()).toContain('kafka')
  })

  it('submits the search to /catalog?q=', async () => {
    const w = await mountHome()
    const push = vi.spyOn(router, 'push')
    await w.find('#hub-search').setValue('  kafka ')
    await w.find('form').trigger('submit')
    expect(push).toHaveBeenCalledWith({ path: '/catalog', query: { q: 'kafka' } })
    push.mockClear()
    await w.find('#hub-search').setValue('')
    await w.find('form').trigger('submit')
    expect(push).toHaveBeenCalledWith({ path: '/catalog' })
  })

  it('focuses the search on "/" but not while typing in an input', async () => {
    const w = await mountHome()
    const input = w.find('#hub-search').element as HTMLInputElement
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }))
    expect(document.activeElement).toBe(input)

    input.blur()
    const other = document.createElement('input')
    document.body.appendChild(other)
    other.focus()
    const ev = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
    other.dispatchEvent(ev)
    expect(document.activeElement).toBe(other)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('shows the empty message and hides the sections for an empty catalog', async () => {
    metadata.value = meta([])
    const w = await mountHome()
    expect(w.find('[data-testid="catalog-empty"]').text()).toContain('No catalog entries')
    expect(w.find('[data-testid="categories"]').exists()).toBe(false)
    expect(w.text()).not.toContain('Featured connectors')
    expect(w.find('[data-testid="logo-mosaic"]').exists()).toBe(false)
  })

  it('shows the error banner and hides the sections on a metadata error', async () => {
    metadata.value = null
    error.value = { type: 'x', title: 'Metadata unavailable', status: 500 } as ProblemDetail
    const w = await mountHome()
    expect(w.find('[role="alert"]').text()).toContain('Metadata unavailable')
    expect(w.find('[data-testid="categories"]').exists()).toBe(false)
    await w.get('[data-testid="metadata-retry"]').trigger('click')
    expect(reloadMock).toHaveBeenCalledTimes(1)
  })

  it('shows busy skeletons while loading', async () => {
    metadata.value = null
    isLoading.value = true
    const w = await mountHome()
    expect(w.find('[data-testid="home-loading"]').attributes('aria-busy')).toBe('true')
    expect(w.find('[data-testid="categories"]').exists()).toBe(false)
  })

  it('copies the npx command and shows a visible message when copying fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const w = await mountHome()
    await w.find('[data-testid="copy-npx"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('npx operaton-starter')
    expect(w.find('[data-testid="copy-failed"]').exists()).toBe(false)

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeText.mockRejectedValue(new Error('denied'))
    await w.find('[data-testid="copy-npx"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="copy-failed"]').text()).toContain("Couldn't copy")
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('renders an image icon on a featured connector and no runtime logo for logo-less connectors', async () => {
    metadata.value = meta([
      entry('sms', 'connector', {
        runtime: 'spring-boot',
        icon: '/icons/sms.svg',
        sourceRepoSha: 'abc123'
      }),
      entry('a2a', 'connector', { runtime: 'spring-boot' })
    ])
    const w = await mountHome()
    const img = w.get('[data-testid="connector-icon"]')
    expect(img.attributes('src')).toBe(
      'https://raw.githubusercontent.com/operaton/hub/abc123/icons/sms.svg'
    )
    expect(img.attributes('alt')).toBe('')
    // the second connector has no logo of its own: monogram, not the Spring Boot logo
    const cards = w.findAll('[data-testid="connector-card"]')
    expect(cards).toHaveLength(2)
    expect(cards.some((c) => c.html().includes('Spring Boot'))).toBe(false)
    expect(w.findAll('a').some((a) => a.html().includes('Spring Boot'))).toBe(false)
  })
})
