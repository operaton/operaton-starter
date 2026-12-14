import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref } from 'vue'
import type { Example, Metadata, ProblemDetail } from '@/generated/types'

const metadata = ref<Metadata | null>(null)
const isLoading = ref(false)
const error = ref<ProblemDetail | null>(null)
vi.mock('@/composables/useMetadata', () => ({
  useMetadata: () => ({ data: metadata, isLoading, error, reload: vi.fn() })
}))

const recordInstall = vi.fn(async () => {})
const bumpDownload = vi.fn()
vi.mock('@/features/examples/useExampleCounters', () => ({
  formatCount: (n: number) => String(n),
  useExampleCounters: () => ({
    countsFor: () => ({ likes: 3, downloads: 7 }),
    isLiked: () => false,
    like: vi.fn(),
    bumpDownload,
    recordInstall
  })
}))

const download = vi.fn(async () => {})
vi.mock('@/features/examples/useExampleDownload', () => ({
  useExampleDownload: () => ({
    getStatus: () => ({ state: 'success' }),
    download,
    retry: vi.fn()
  })
}))

import { stripNulls } from '@/generated/api'
import DetailView from '../DetailView.vue'
import { useProjectTray } from '@/features/marketplace/useProjectTray'

function ex(over: Partial<Example> & { id: string }): Example {
  return {
    title: over.id,
    path: 'p',
    shortDescription: `desc ${over.id}`,
    sourceRepo: 'operaton/ext',
    sourceRepoUrl: 'https://github.com/operaton/ext',
    ...over
  }
}

const kafka = ex({
  id: 'kafka',
  title: 'Kafka connector',
  kind: 'connector',
  integrations: ['kafka', 'postgres'],
  javaVersion: '21',
  operatonVersion: '2.0',
  coordinates: [
    { type: 'maven', name: 'org.operaton:kafka', version: '1.2.3', label: 'Connector' }
  ],
  authors: [{ name: 'Operaton team' }],
  license: 'Apache-2.0',
  lastUpdated: '2026-06-10',
  longDescription: 'Hello **world**',
  documentationUrl: 'https://docs.example.org'
})
const sdk = ex({
  id: 'go',
  title: 'Go client',
  kind: 'client-sdk',
  coordinates: [{ type: 'go', name: 'github.com/operaton/go' }]
})
const sample = ex({
  id: 'order-kafka',
  title: 'Order sample',
  kind: 'example',
  sourceRepo: 'operaton/examples',
  integrations: ['kafka', 'mailpit']
})
const unrelated = ex({ id: 'other', kind: 'example', integrations: ['dmn'] })

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/catalog/:owner/:repo/:id', component: DetailView },
      { path: '/catalog', component: { template: '<div />' } }
    ]
  })
  await router.push(path)
  await router.isReady()
  return mount(DetailView, { global: { plugins: [router] }, attachTo: document.body })
}

beforeEach(() => {
  metadata.value = {
    projectTypes: [],
    buildSystems: [],
    globalOptions: { javaVersions: { options: [17], default: 17 } },
    examples: [kafka, sdk, sample, unrelated]
  } as Metadata
  isLoading.value = false
  error.value = null
  recordInstall.mockClear()
  bumpDownload.mockClear()
  download.mockClear()
  useProjectTray().clear()
  localStorage.clear()
  Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => {}) } })
})

describe('DetailView', () => {
  it('renders a string requires and coordinates normalised from server nulls', async () => {
    const pulsar = stripNulls<Example>(
      JSON.parse(
        JSON.stringify({
          ...ex({ id: 'pulsar', kind: 'plugin', requires: 'Operaton 2.0, 2.1, 2.2' }),
          coordinates: [{ type: 'maven', name: 'io.x:pulsar', label: null, version: '0.1.0' }],
          javaVersion: null
        })
      )
    )
    metadata.value = { ...metadata.value, examples: [pulsar] } as Metadata
    const w = await mountAt('/catalog/operaton/ext/pulsar')
    expect(w.find('h1').text()).toBe('pulsar')
    const compat = w.find('[data-testid="compat"]').text()
    expect(compat).toContain('Requires')
    expect(compat).toContain('Operaton 2.0, 2.1, 2.2')
  })

  it('renders raw label: null coordinates without throwing', async () => {
    const raw = ex({
      id: 'raw',
      kind: 'plugin',
      requires: 'Java 21+',
      coordinates: [{ type: 'maven', name: 'io.x:raw', label: null as never, version: '1.0.0' }]
    })
    metadata.value = { ...metadata.value, examples: [raw] } as Metadata
    const w = await mountAt('/catalog/operaton/ext/raw')
    expect(w.find('h1').text()).toBe('raw')
    expect(w.find('[data-testid="compat"]').text()).toContain('Java 21+')
  })

  it('resolves the entry by owner/repo/id and sets the title', async () => {
    const w = await mountAt('/catalog/operaton/ext/kafka')
    expect(w.find('h1').text()).toBe('Kafka connector')
    expect(w.findAll('h1')).toHaveLength(1)
    expect(document.title).toBe('Kafka connector · Operaton Starter')
    expect(w.find('[aria-current="page"]').text()).toBe('Kafka connector')
    expect(w.find('[data-testid="meta-row"]').text()).toContain('Operaton team')
    expect(w.find('[data-testid="meta-row"]').text()).toContain('1.2.3')
    expect(w.find('[data-testid="meta-row"]').text()).toContain('10 Jun 2026')
    expect(w.find('.long-description strong').text()).toBe('world')
  })

  it('shows Not found for an unknown entry, with a link back', async () => {
    const w = await mountAt('/catalog/operaton/ext/nope')
    expect(w.find('h1').text()).toBe('Not found')
    expect(w.find('a[href="/catalog"]').exists()).toBe(true)
  })

  it('does not resolve an id under the wrong repository', async () => {
    const w = await mountAt('/catalog/operaton/examples/kafka')
    expect(w.find('h1').text()).toBe('Not found')
  })

  it('shows a skeleton while loading and an error banner on failure', async () => {
    metadata.value = null
    isLoading.value = true
    let w = await mountAt('/catalog/operaton/ext/kafka')
    expect(w.find('[aria-busy="true"]').exists()).toBe(true)
    isLoading.value = false
    error.value = { type: 'about:blank', title: 'Boom', status: 500 } as ProblemDetail
    w = await mountAt('/catalog/operaton/ext/kafka')
    expect(w.find('[role="alert"]').text()).toContain('Boom')
  })

  it('switches the snippet between the three build systems', async () => {
    const w = await mountAt('/catalog/operaton/ext/kafka')
    const snippet = () => w.find('[data-testid="snippet"]').text()
    expect(snippet()).toContain('<artifactId>kafka</artifactId>')
    await w.find('[data-testid="build-gradle-groovy"]').setValue(true)
    expect(snippet()).toBe("implementation 'org.operaton:kafka:1.2.3'")
    await w.find('[data-testid="build-gradle-kotlin"]').setValue(true)
    expect(snippet()).toBe('implementation("org.operaton:kafka:1.2.3")')
    await w.find('[data-testid="build-maven"]').setValue(true)
    expect(snippet()).toContain('<dependency>')
  })

  it('copies the snippet and records the install', async () => {
    const w = await mountAt('/catalog/operaton/ext/kafka')
    await w.find('[data-testid="copy-snippet"]').trigger('click')
    await flushPromises()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('<artifactId>kafka</artifactId>')
    )
    expect(recordInstall).toHaveBeenCalledOnce()
    expect(w.find('[data-testid="copy-snippet"]').text()).toBe('Copied')
  })

  it('shows a visible message when the clipboard fails and records nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) }
    })
    const w = await mountAt('/catalog/operaton/ext/kafka')
    await w.find('[data-testid="copy-snippet"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="copy-failed"]').text()).toContain("Couldn't copy")
    expect(recordInstall).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('toggles the project tray with aria-pressed', async () => {
    const w = await mountAt('/catalog/operaton/ext/kafka')
    const btn = () => w.find('[data-testid="cta-tray"]')
    expect(btn().attributes('aria-pressed')).toBe('false')
    expect(btn().text()).toBe('Add to project')
    await btn().trigger('click')
    expect(btn().attributes('aria-pressed')).toBe('true')
    expect(btn().text()).toBe('Added')
    expect(useProjectTray().has('operaton/ext/kafka')).toBe(true)
    await btn().trigger('click')
    expect(useProjectTray().has('operaton/ext/kafka')).toBe(false)
  })

  it('selects examples that use the extension and hides the section when none', async () => {
    const w = await mountAt('/catalog/operaton/ext/kafka')
    const cards = w.findAll('[data-testid="related-card"]')
    expect(cards).toHaveLength(1)
    expect(cards[0]!.text()).toContain('Order sample')
    expect(cards[0]!.attributes('href')).toBe('/catalog/operaton/examples/order-kafka')

    const w2 = await mountAt('/catalog/operaton/ext/go')
    expect(w2.find('[data-testid="related"]').exists()).toBe(false)
  })

  it('shows often-used-together integrations', async () => {
    const w = await mountAt('/catalog/operaton/ext/kafka')
    expect(w.find('[data-testid="together"]').text()).toContain('mailpit')
  })

  it('omits compatibility rows for absent values', async () => {
    const w = await mountAt('/catalog/operaton/ext/kafka')
    const labels = w.findAll('[data-testid="compat-row"] dt').map((d) => d.text())
    expect(labels).toEqual(['Operaton version', 'Java'])
    const w2 = await mountAt('/catalog/operaton/ext/go')
    expect(w2.find('[data-testid="compat"]').exists()).toBe(false)
  })

  it('offers download and GitHub for an example, and no install snippet', async () => {
    const w = await mountAt('/catalog/operaton/examples/order-kafka')
    expect(w.find('[data-testid="cta-github"]').exists()).toBe(true)
    expect(w.find('[data-testid="cta-tray"]').exists()).toBe(false)
    expect(w.find('[data-testid="get-example"]').text()).toContain(
      'Download the ZIP or clone from GitHub'
    )
    await w.find('button.download-button').trigger('click')
    await flushPromises()
    expect(download).toHaveBeenCalled()
    expect(bumpDownload).toHaveBeenCalled()
  })

  it('offers a copy-install button for a non-maven extension', async () => {
    const w = await mountAt('/catalog/operaton/ext/go')
    expect(w.find('[data-testid="cta-tray"]').exists()).toBe(false)
    const btn = w.find('[data-testid="cta-copy-install"]')
    expect(btn.text()).toBe('Copy install command')
    await btn.trigger('click')
    await flushPromises()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('go get github.com/operaton/go')
    expect(recordInstall).toHaveBeenCalledOnce()
  })

  it('shows the not-found state when metadata has no examples', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    metadata.value = {
      projectTypes: [],
      buildSystems: [],
      globalOptions: {}
    } as unknown as Metadata
    const w = await mountAt('/catalog/operaton/ext/kafka')
    expect(w.find('[data-testid="not-found"]').exists()).toBe(true)
    metadata.value = { ...metadata.value, examples: [] } as Metadata
    const w2 = await mountAt('/catalog/operaton/ext/kafka')
    expect(w2.find('[data-testid="not-found"]').exists()).toBe(true)
  })

  it('sanitizes the long description', async () => {
    metadata.value = {
      ...metadata.value,
      examples: [
        {
          ...kafka,
          longDescription: 'ok <script>alert(1)</script><img src=x onerror="alert(2)"> **bold**'
        }
      ]
    } as Metadata
    const w = await mountAt('/catalog/operaton/ext/kafka')
    const html = w.find('.long-description').html()
    expect(html).toContain('<strong>bold</strong>')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror')
  })

  it('drops javascript: and data: manifest URLs from links and keeps http(s)', async () => {
    metadata.value = {
      ...metadata.value,
      examples: [
        {
          ...kafka,
          sourceRepoUrl: 'javascript:alert(1)',
          documentationUrl: 'data:text/html,<script>alert(1)</script>'
        }
      ]
    } as Metadata
    const bad = await mountAt('/catalog/operaton/ext/kafka')
    expect(
      bad.findAll('a').some((a) => /^(javascript|data):/.test(a.attributes('href') ?? ''))
    ).toBe(false)
    expect(bad.findAll('[data-testid="unsafe-link"]')).toHaveLength(2)
    metadata.value = { ...metadata.value, examples: [kafka] } as Metadata
    const good = await mountAt('/catalog/operaton/ext/kafka')
    expect(good.find('a[href="https://docs.example.org/"]').exists()).toBe(true)
  })

  it('renders an image icon given as a repo path in the tile', async () => {
    metadata.value = {
      ...metadata.value,
      examples: [
        {
          ...kafka,
          id: 'pdf',
          title: 'PDF',
          integrations: [],
          coordinates: [],
          icon: '/icons/pdf.svg',
          sourceRepoSha: 'abc123'
        }
      ]
    } as Metadata
    const w = await mountAt('/catalog/operaton/ext/pdf')
    const img = w.get('[data-testid="detail-icon"]')
    expect(img.attributes('src')).toBe(
      'https://raw.githubusercontent.com/operaton/ext/abc123/icons/pdf.svg'
    )
    expect(img.attributes('alt')).toBe('')
  })
})
