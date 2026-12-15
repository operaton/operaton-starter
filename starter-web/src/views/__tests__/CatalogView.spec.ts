import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref } from 'vue'
import type { Example } from '@/generated/types'
import { useProjectTray } from '@/features/marketplace/useProjectTray'

const mk = (over: Partial<Example> & { id: string }): Example => ({
  title: over.id.toUpperCase(),
  path: over.id,
  shortDescription: `desc ${over.id}`,
  sourceRepo: 'o/r',
  ...over
})
const tag = (category: 'RUNTIME' | 'BUILD_SYSTEM', label: string) => ({ category, label })
const mvn = (name: string) => ({
  type: 'maven' as const,
  name: `org.operaton:${name}`,
  version: '1.0'
})

const data = [
  mk({
    id: 'kafka',
    kind: 'connector',
    authors: [{ name: 'Kafka Author' }],
    lastUpdated: '2025-01-01',
    integrations: ['kafka'],
    coordinates: [mvn('kafka')],
    tags: [tag('RUNTIME', 'Spring Boot'), tag('BUILD_SYSTEM', 'Maven')]
  }),
  mk({
    id: 'mail',
    kind: 'connector',
    lastUpdated: '2024-01-01',
    integrations: ['rest'],
    tags: [tag('BUILD_SYSTEM', 'Gradle')]
  }),
  mk({ id: 'otel', kind: 'plugin', lastUpdated: '2023-01-01', coordinates: [mvn('otel')] }),
  mk({ id: 'pygo', kind: 'client-sdk' }),
  mk({
    id: 'order',
    lastUpdated: '2026-01-01',
    integrations: ['kafka'],
    bpmnConcepts: ['Compensation'],
    tags: [tag('RUNTIME', 'Spring Boot'), tag('BUILD_SYSTEM', 'Maven')]
  }),
  mk({
    id: 'loan',
    lastUpdated: '2022-01-01',
    bpmnConcepts: ['DMN'],
    tags: [tag('RUNTIME', 'Quarkus')]
  })
]
const metadataError = ref<{ title: string } | null>(null)
const isLoading = ref(false)
const counterError = ref<{ title: string } | null>(null)
const counterTable: Record<string, { likes: number; downloads: number }> = {
  'o/r/kafka': { likes: 1, downloads: 10 },
  'o/r/mail': { likes: 9, downloads: 2 },
  'o/r/otel': { likes: 0, downloads: 0 },
  'o/r/pygo': { likes: 0, downloads: 0 },
  'o/r/order': { likes: 3, downloads: 99 },
  'o/r/loan': { likes: 1, downloads: 1 }
}
const countersAvailable = ref(true)

const reloadMock = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useMetadata', () => ({
  useMetadata: () => ({
    data: ref({ examples: data }),
    isLoading,
    error: metadataError,
    reload: reloadMock
  })
}))
vi.mock('@/features/examples/useExampleCounters', () => ({
  formatCount: (n: number) => String(n),
  useExampleCounters: () => ({
    available: countersAvailable,
    error: counterError,
    countsFor: (e: Example) =>
      countersAvailable.value ? (counterTable[`${e.sourceRepo}/${e.id}`] ?? null) : null,
    isLiked: () => false,
    like: vi.fn(),
    bumpDownload: vi.fn(),
    recordInstall: vi.fn()
  })
}))

import CatalogView from '../CatalogView.vue'

async function mountAt(url: string) {
  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/catalog', component: CatalogView },
      { path: '/catalog/:o/:r/:id', component: stub },
      { path: '/configure', component: stub }
    ]
  })
  await router.push(url)
  await router.isReady()
  const wrapper = mount(CatalogView, { global: { plugins: [router] } })
  return { wrapper, router }
}
const titles = (w: ReturnType<typeof mount>) =>
  w.findAll('[data-testid="catalog-card"] h3').map((h) => h.text())
const catCount = (w: ReturnType<typeof mount>, kind: string) =>
  w.get(`[data-testid="cat-${kind}"] [data-testid="cat-count"]`).text()

beforeEach(() => {
  localStorage.clear()
  useProjectTray().clear()
  metadataError.value = null
  counterError.value = null
  isLoading.value = false
  countersAvailable.value = true
})
afterEach(() => vi.restoreAllMocks())

describe('CatalogView URL -> filters', () => {
  it('shows everything under the Marketplace title by default', async () => {
    const { wrapper } = await mountAt('/catalog')
    expect(wrapper.get('h1').text()).toBe('Marketplace')
    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.get('[data-testid="result-count"]').text()).toBe('6 results')
    expect(wrapper.get('[data-testid="cat-all"]').attributes('aria-current')).toBe('page')
  })

  it('applies kind and renders its title and lead', async () => {
    const { wrapper } = await mountAt('/catalog?kind=connector')
    expect(wrapper.get('h1').text()).toBe('Connectors')
    expect(wrapper.get('[data-testid="catalog-lead"]').text()).toContain('external systems')
    expect(titles(wrapper).sort()).toEqual(['KAFKA', 'MAIL'])
    expect(wrapper.get('[data-testid="cat-connector"]').attributes('aria-current')).toBe('page')
  })

  it('ignores an unknown kind', async () => {
    const { wrapper } = await mountAt('/catalog?kind=bogus')
    expect(wrapper.get('h1').text()).toBe('Marketplace')
  })

  it('applies q and shows a removable search chip', async () => {
    const { wrapper, router } = await mountAt('/catalog?q=kafka')
    expect(titles(wrapper).sort()).toEqual(['KAFKA', 'ORDER'])
    await wrapper.get('[aria-label="Remove filter Search: kafka"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.q).toBeUndefined()
    expect(wrapper.get('[data-testid="result-count"]').text()).toBe('6 results')
  })

  it('ANDs across facets and ORs within one facet', async () => {
    let { wrapper } = await mountAt('/catalog?runtime=Spring%20Boot&runtime=Quarkus')
    expect(titles(wrapper).sort()).toEqual(['KAFKA', 'LOAN', 'ORDER'])
    ;({ wrapper } = await mountAt('/catalog?runtime=Spring%20Boot&runtime=Quarkus&build=Maven'))
    expect(titles(wrapper).sort()).toEqual(['KAFKA', 'ORDER'])
    ;({ wrapper } = await mountAt('/catalog?integration=kafka&concept=Compensation'))
    expect(titles(wrapper)).toEqual(['ORDER'])
  })

  it('reads sort from the URL, then storage, then defaults to updated', async () => {
    let { wrapper } = await mountAt('/catalog')
    expect(wrapper.get('[data-testid="sort-updated"]').attributes('aria-pressed')).toBe('true')
    expect(titles(wrapper)[0]).toBe('ORDER')
    ;({ wrapper } = await mountAt('/catalog?sort=downloads'))
    expect(wrapper.get('[data-testid="sort-downloads"]').attributes('aria-pressed')).toBe('true')
    expect(titles(wrapper)[0]).toBe('ORDER')
    ;({ wrapper } = await mountAt('/catalog?sort=likes'))
    expect(titles(wrapper)[0]).toBe('MAIL')
  })
})

describe('CatalogView author and last update toggle', () => {
  it('hides the author line by default and shows it with details=1', async () => {
    let { wrapper } = await mountAt('/catalog')
    const toggle = wrapper.get('[data-testid="details-toggle"]')
    expect(toggle.element.tagName).toBe('BUTTON')
    expect(toggle.text()).toContain('Show author and last update')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('[data-testid="author-line"]').exists()).toBe(false)
    ;({ wrapper } = await mountAt('/catalog?details=1'))
    expect(wrapper.get('[data-testid="details-toggle"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('[data-testid="author-line"]').map((l) => l.text())).toContain(
      'KAKafka Author · updated 1 Jan 2025'
    )
  })

  it('writes details=1 to the URL and keeps it across filter and sort changes', async () => {
    const { wrapper, router } = await mountAt('/catalog?kind=connector')
    await wrapper.get('[data-testid="details-toggle"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ kind: 'connector', details: '1' })
    expect(wrapper.find('[data-testid="author-line"]').exists()).toBe(true)
    await wrapper.get('[data-testid="sort-likes"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({
      kind: 'connector',
      sort: 'likes',
      details: '1'
    })
    await wrapper.get('[data-testid="details-toggle"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ kind: 'connector', sort: 'likes' })
    expect(wrapper.find('[data-testid="author-line"]').exists()).toBe(false)
  })
})

describe('CatalogView runtime facet', () => {
  it('is offered for all examples but hidden for client SDKs (one per runtime)', async () => {
    const all = await mountAt('/catalog')
    expect(all.wrapper.find('[data-testid="facet-runtime"]').exists()).toBe(true)
    const sdk = await mountAt('/catalog?kind=client-sdk')
    expect(sdk.wrapper.find('[data-testid="facet-runtime"]').exists()).toBe(false)
  })

  it('drops a selected runtime when switching to client SDKs', async () => {
    const { wrapper, router } = await mountAt('/catalog?runtime=Quarkus')
    await wrapper.get('[data-testid="cat-client-sdk"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ kind: 'client-sdk' })
  })
})

describe('CatalogView filters -> URL', () => {
  it('writes kind, facets and sort with router.replace (no history entries)', async () => {
    const { wrapper, router } = await mountAt('/catalog')
    const replace = vi.spyOn(router, 'replace')
    const push = vi.spyOn(router, 'push')
    await wrapper.get('[data-testid="cat-plugin"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ kind: 'plugin' })
    await wrapper.get('[data-testid="cat-all"]').trigger('click')
    await flushPromises()
    const box = wrapper.find('[data-testid="facet-runtime"] input[value="Quarkus"]')
    await box.setValue(true)
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ runtime: ['Quarkus'] })
    await wrapper.get('[data-testid="sort-likes"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ runtime: ['Quarkus'], sort: 'likes' })
    expect(localStorage.getItem('operaton-starter.gallery-sort')).toBe('likes')
    expect(replace).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('follows back/forward style URL changes', async () => {
    const { wrapper, router } = await mountAt('/catalog')
    await router.replace('/catalog?kind=client-sdk')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Client SDKs')
    expect(titles(wrapper)).toEqual(['PYGO'])
  })

  it('removes a facet chip', async () => {
    const { wrapper, router } = await mountAt('/catalog?build=Maven')
    await wrapper.get('[aria-label="Remove filter Maven"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.build).toBeUndefined()
  })
})

describe('CatalogView counts', () => {
  it('shows category counts that follow the search but not the kind', async () => {
    const { wrapper } = await mountAt('/catalog?kind=plugin&q=kafka')
    expect(catCount(wrapper, 'all')).toBe('2')
    expect(catCount(wrapper, 'connector')).toBe('1')
    expect(catCount(wrapper, 'example')).toBe('1')
    expect(catCount(wrapper, 'plugin')).toBe('0')
  })

  it('shows facet counts excluding the facet itself', async () => {
    const { wrapper } = await mountAt('/catalog?runtime=Quarkus')
    const spring = wrapper.get('[data-testid="facet-runtime"] input[value="Spring Boot"]')
    expect(spring.element.closest('label')!.textContent).toContain('2')
    // an option with no result in the current selection is hidden
    expect(wrapper.find('[data-testid="facet-integration"] input[value="kafka"]').exists()).toBe(
      false
    )
  })

  it('keeps a selected option visible even when it has no result', async () => {
    const { wrapper } = await mountAt('/catalog?runtime=Quarkus&integration=kafka')
    const kafka = wrapper.get('[data-testid="facet-integration"] input[value="kafka"]')
    expect((kafka.element as HTMLInputElement).checked).toBe(true)
  })

  it('shows no complexity facet', async () => {
    const { wrapper } = await mountAt('/catalog')
    expect(wrapper.find('[data-testid="facet-complexity"]').exists()).toBe(false)
  })
})

describe('CatalogView states', () => {
  it('shows the empty state with a working clear action', async () => {
    const { wrapper, router } = await mountAt('/catalog?q=zzzz&runtime=Quarkus')
    expect(wrapper.text()).toContain('Nothing matches these filters')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Clear filters')!
      .trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    expect(titles(wrapper)).toHaveLength(6)
  })

  it('shows dashes, not zeros, when counters are unavailable', async () => {
    countersAvailable.value = false
    counterError.value = { title: 'Counts are unavailable' }
    const { wrapper } = await mountAt('/catalog')
    expect(wrapper.text()).toContain('Counts are unavailable')
    const likes = wrapper.findAll('[data-testid="like-count"]').map((l) => l.text())
    expect(likes).toHaveLength(6)
    expect(new Set(likes)).toEqual(new Set(['–']))
  })

  it('shows the metadata error and a busy skeleton while loading', async () => {
    metadataError.value = { title: 'Metadata failed' }
    isLoading.value = true
    const { wrapper } = await mountAt('/catalog')
    expect(wrapper.text()).toContain('Metadata failed')
    expect(wrapper.get('[data-testid="results"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.find('[data-testid="catalog-loading"]').exists()).toBe(true)
    await wrapper.get('[data-testid="metadata-retry"]').trigger('click')
    expect(reloadMock).toHaveBeenCalledTimes(1)
  })

  it('collapses the rail behind a Filters disclosure button', async () => {
    const { wrapper } = await mountAt('/catalog')
    const btn = wrapper.get('[data-testid="filters-toggle"]')
    expect(btn.attributes('aria-expanded')).toBe('false')
    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('aside[aria-label="Categories and filters"]').classes()).toContain('flex')
  })
})

describe('CatalogView project tray', () => {
  it('lists items, removes them and shows the empty hint', async () => {
    const { wrapper } = await mountAt('/catalog')
    expect(wrapper.get('[data-testid="tray-empty"]').exists()).toBe(true)
    await wrapper.findAll('[data-testid="cta-tray"]')[0]!.trigger('click')
    expect(wrapper.get('[data-testid="tray-count"]').text()).toBe('1 added')
    expect(wrapper.get('[data-testid="tray-hint"]').text()).toContain(
      'Copy the dependencies into your build file'
    )
    await wrapper
      .get('[aria-label^="Remove "][aria-label$="KAFKA"], [aria-label="Remove OTEL"]')
      .trigger('click')
    expect(wrapper.get('[data-testid="tray-count"]').text()).toBe('0 added')
    expect(wrapper.find('[data-testid="tray-list"]').exists()).toBe(false)
  })

  it('copies the snippet for the selected build system', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { wrapper } = await mountAt('/catalog?kind=plugin')
    await wrapper.get('[data-testid="cta-tray"]').trigger('click')
    await wrapper.get('[data-testid="tray-build-gradle-kotlin"]').trigger('click')
    await wrapper.get('[data-testid="tray-copy"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0]![0]).toContain('org.operaton:otel')
    expect(writeText.mock.calls[0]![0]).toContain('implementation')
    expect(wrapper.get('[data-testid="tray-copy"]').text()).toBe('Copied')
    expect(wrapper.find('[data-testid="copy-failed"]').exists()).toBe(false)
  })

  it('shows the snippets in a pre and a message when the clipboard fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { wrapper } = await mountAt('/catalog?kind=plugin')
    await wrapper.get('[data-testid="cta-tray"]').trigger('click')
    await wrapper.get('[data-testid="tray-copy"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="copy-failed"]').text()).toContain("Couldn't copy")
    expect(wrapper.get('[data-testid="copy-fallback"]').text()).toContain(
      '<artifactId>otel</artifactId>'
    )
    expect(warn).toHaveBeenCalled()
  })

  it('opens the generator with the build system chosen in the tray', async () => {
    const { wrapper } = await mountAt('/catalog')
    const link = () => wrapper.get('[data-testid="tray-generator"]')
    expect(link().attributes('href')).toBe('/configure?buildSystem=MAVEN')
    expect(link().text()).toBe('Open the generator')
    await wrapper.get('[data-testid="tray-build-gradle-groovy"]').trigger('click')
    expect(link().attributes('href')).toBe('/configure?buildSystem=GRADLE_GROOVY')
    await wrapper.get('[data-testid="tray-build-gradle-kotlin"]').trigger('click')
    expect(link().attributes('href')).toBe('/configure?buildSystem=GRADLE_KOTLIN')
  })
})
