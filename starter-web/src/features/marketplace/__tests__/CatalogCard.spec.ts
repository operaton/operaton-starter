import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { h } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { Example, ExampleCounters } from '@/generated/types'
import type { DownloadStatus } from '@/features/examples/useExampleDownload'

const getExampleCounters = vi.fn()
const likeExample = vi.fn()
const unlikeExample = vi.fn()
const recordExampleInstall = vi.fn()

const SHA = 'abc1234def'
const base: Example = {
  id: 'leave-request',
  title: 'Leave Request',
  path: 'leave-request',
  shortDescription: 'Approval flow.',
  sourceRepo: 'operaton/examples',
  sourceRepoSha: SHA
}
const ex = (over: Partial<Example> = {}): Example => ({ ...base, ...over })

const available: ExampleCounters = {
  available: true,
  counters: {
    'operaton/examples/leave-request': { likes: 128, downloads: 2140 },
    'operaton/examples/kafka': { likes: 1, downloads: 1 },
    'operaton/examples/pdf': { likes: 0, downloads: 0 }
  }
}

async function mountCard(
  example: Example,
  opts: { counters?: ExampleCounters; downloadStatus?: DownloadStatus; showDetails?: boolean } = {}
) {
  vi.resetModules()
  vi.doMock('@/generated/api', () => ({
    getExampleCounters,
    likeExample,
    unlikeExample,
    recordExampleInstall
  }))
  getExampleCounters.mockResolvedValue(opts.counters ?? available)
  const Card = (await import('../CatalogCard.vue')).default
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }]
  })
  const w = mount(Card, {
    props: {
      example,
      ...(opts.downloadStatus ? { downloadStatus: opts.downloadStatus } : {}),
      ...(opts.showDetails !== undefined ? { showDetails: opts.showDetails } : {})
    },
    global: { plugins: [router] }
  })
  await flushPromises()
  return w
}

describe('CatalogCard preview ladder', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('1: uses the first screenshot from raw.githubusercontent with alt text', async () => {
    const w = await mountCard(
      ex({ screenshots: ['docs/a.png', 'docs/b.png'], integrations: ['kafka'] })
    )
    expect(w.get('[data-testid="card-preview"]').attributes('data-preview')).toBe('screenshot')
    const img = w.get('[data-testid="card-preview"] img')
    expect(img.attributes('src')).toBe(
      `https://raw.githubusercontent.com/operaton/examples/${SHA}/docs/a.png`
    )
    expect(img.attributes('alt')).toBe('Screenshot of Leave Request')
    // whole diagram visible: screenshots are mostly BPMN diagrams, cropping cuts them off
    expect(img.classes()).toContain('object-contain')
  })

  it('1b: falls to the next rung when the screenshot fails to load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const w = await mountCard(
      ex({ kind: 'connector', screenshots: ['a.png'], integrations: ['kafka'] })
    )
    await w.get('[data-testid="card-preview"] img').trigger('error')
    expect(w.get('[data-testid="card-preview"]').attributes('data-preview')).toBe('logo')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('1c: ignores screenshots when the URL cannot be built (no sha)', async () => {
    const w = await mountCard(ex({ screenshots: ['a.png'], sourceRepoSha: undefined, icon: '🧩' }))
    expect(w.get('[data-testid="card-preview"]').attributes('data-preview')).toBe('emoji')
  })

  it('2: renders the logo tile on a 1F tint of the brand color', async () => {
    const w = await mountCard(ex({ id: 'kafka', title: 'Kafka', kind: 'connector' }))
    const preview = w.get('[data-testid="card-preview"]')
    expect(preview.attributes('data-preview')).toBe('logo')
    expect(preview.attributes('style')).toContain('background')
    expect(preview.html()).toContain('aria-label="Apache Kafka"')
    expect(preview.find('span.w-\\[76px\\]').exists()).toBe(true)
    expect(preview.find('[data-testid="preview-command"]').exists()).toBe(false)
    // jsdom normalises the colour: #231F20 + 1F alpha
    expect(preview.element.getAttribute('style')).toMatch(/rgba\(35, 31, 32, 0\.12|#231F201F/i)
  })

  it('2b: client SDKs show the install command of the first non-maven coordinate', async () => {
    const w = await mountCard(
      ex({
        id: 'go',
        title: 'Go Client',
        kind: 'client-sdk',
        coordinates: [{ type: 'go', name: 'github.com/a/go-client' }]
      })
    )
    expect(w.get('[data-testid="preview-command"]').text()).toBe('go get github.com/a/go-client')
  })

  it('3a: renders an image icon given as a repo path at the pinned SHA', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const w = await mountCard(ex({ id: 'pdf', title: 'PDF', icon: '/icons/pdf.svg' }))
    expect(w.get('[data-testid="card-preview"]').attributes('data-preview')).toBe('icon')
    const img = w.get('[data-testid="preview-icon"]')
    expect(img.attributes('src')).toBe(
      `https://raw.githubusercontent.com/operaton/examples/${SHA}/icons/pdf.svg`
    )
    expect(img.attributes('alt')).toBe('')
    await img.trigger('error')
    expect(w.get('[data-testid="card-preview"]').attributes('data-preview')).toBe('monogram')
    warn.mockRestore()
  })

  it('3: shows an emoji icon in a white tile when no logo matches', async () => {
    const w = await mountCard(ex({ id: 'pdf', title: 'PDF', icon: '🔌', kind: 'connector' }))
    expect(w.get('[data-testid="card-preview"]').attributes('data-preview')).toBe('emoji')
    expect(w.get('[data-testid="preview-emoji"]').text()).toBe('🔌')
  })

  it('3b: a path-like icon without a pinned SHA falls through to the monogram', async () => {
    const w = await mountCard(
      ex({ id: 'pdf', title: 'PDF thing', icon: '/icons/x.png', sourceRepoSha: undefined })
    )
    expect(w.get('[data-testid="card-preview"]').attributes('data-preview')).toBe('monogram')
  })

  it('4: falls back to a monogram on the ink tile', async () => {
    const w = await mountCard(ex({ id: 'pdf', title: 'PDF connector', kind: 'connector' }))
    const m = w.get('[data-testid="preview-monogram"]')
    expect(m.text()).toBe('PDF')
    expect(m.classes()).toContain('bg-ink')
  })
})

describe('CatalogCard content', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it.each([
    [undefined, 'Example', 'bg-kind-example-bg'],
    ['example', 'Example', 'bg-kind-example-bg'],
    ['connector', 'Connector', 'bg-kind-connector-bg'],
    ['plugin', 'Plugin', 'bg-kind-plugin-bg'],
    ['client-sdk', 'Client SDK', 'bg-kind-client-sdk-bg']
  ] as const)('kind %s renders badge "%s"', async (kind, text, cls) => {
    const w = await mountCard(ex({ kind }))
    const badge = w.get('[data-testid="kind-badge"]')
    expect(badge.text()).toBe(text)
    expect(badge.classes()).toContain(cls)
  })

  it('links the title to the detail page', async () => {
    const w = await mountCard(ex())
    const a = w.get('h3 a')
    expect(a.attributes('href')).toBe('/catalog/operaton/examples/leave-request')
    expect(a.text()).toBe('Leave Request')
    expect(w.get('article').attributes('aria-labelledby')).toBe(w.get('h3').attributes('id'))
  })

  it('renders the title as plain text without a source repo', async () => {
    const w = await mountCard(ex({ sourceRepo: undefined }))
    expect(w.find('h3 a').exists()).toBe(false)
    expect(w.get('h3').text()).toBe('Leave Request')
  })

  it('clamps the description to three lines', async () => {
    const w = await mountCard(ex({ shortDescription: 'x'.repeat(400) }))
    expect(w.get('p').classes()).toContain('line-clamp-3')
  })

  it('shows the tech strip and at most two concept chips', async () => {
    const w = await mountCard(
      ex({
        runtime: 'spring-boot',
        buildSystem: 'maven',
        integrations: ['postgres', 'rest'],
        bpmnConcepts: ['User task', 'Timer', 'Message']
      })
    )
    const tiles = w.findAll('[data-testid="tech-tile"]')
    expect(tiles.map((t) => t.attributes('title'))).toEqual([
      'Spring Boot',
      'Apache Maven',
      'PostgreSQL'
    ])
    expect(w.findAll('[data-testid="concept-chip"]').map((c) => c.text())).toEqual([
      'User task',
      'Timer'
    ])
  })

  it('omits the strip row when there is nothing to show', async () => {
    const w = await mountCard(ex())
    expect(w.find('[data-testid="tech-tile"]').exists()).toBe(false)
    expect(w.find('[data-testid="concept-chip"]').exists()).toBe(false)
  })

  it('hides the author and updated line by default', async () => {
    const w = await mountCard(
      ex({ authors: [{ name: 'Karsten Thoms' }], lastUpdated: '2026-06-10' })
    )
    expect(w.find('[data-testid="author-line"]').exists()).toBe(false)
    expect(w.text()).not.toContain('Karsten Thoms')
  })

  it('shows initials, author and updated date with showDetails', async () => {
    const w = await mountCard(
      ex({ authors: [{ name: 'Karsten Thoms' }, { name: 'Other' }], lastUpdated: '2026-06-10' }),
      { showDetails: true }
    )
    const line = w.get('[data-testid="author-line"]')
    expect(line.text()).toBe('KTKarsten Thoms · updated 10 Jun 2026')
    expect(line.get('[aria-hidden="true"]').text()).toBe('KT')
  })

  it('omits absent author parts instead of inventing them', async () => {
    const onlyAuthor = await mountCard(ex({ authors: [{ name: 'operaton-extensions' }] }), {
      showDetails: true
    })
    expect(onlyAuthor.get('[data-testid="author-line"]').text()).toContain('operaton-extensions')
    expect(onlyAuthor.get('[data-testid="author-line"]').text()).not.toContain('updated')
    const onlyDate = await mountCard(ex({ lastUpdated: '2026-12-02' }), { showDetails: true })
    const t = onlyDate.get('[data-testid="author-line"]')
    expect(t.text()).toBe('updated 2 Dec 2026')
    expect(t.find('[aria-hidden="true"]').exists()).toBe(false)
    const none = await mountCard(ex(), { showDetails: true })
    expect(none.find('[data-testid="author-line"]').exists()).toBe(false)
  })
})

describe('CatalogCard like and download counts', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('renders formatted counts with accessible like semantics', async () => {
    const w = await mountCard(ex())
    expect(w.get('[data-testid="download-count"]').text()).toBe('2.1k')
    expect(w.get('[data-testid="download-count"]').attributes('aria-label')).toBe('2140 downloads')
    const btn = w.get('button.like-btn')
    expect(btn.attributes('aria-label')).toBe('Like Leave Request, 128 likes')
    expect(btn.attributes('aria-pressed')).toBe('false')
    expect(btn.attributes('aria-disabled')).toBeUndefined()
    const note = w.get(`#${btn.attributes('aria-describedby')}`)
    expect(note.classes()).toContain('sr-only')
    expect(note.text()).toBe('You can take back a like by clicking again.')
  })

  it('shows dashes and disables like when counts are unavailable', async () => {
    const w = await mountCard(ex(), { counters: { available: false, counters: {} } })
    expect(w.get('[data-testid="download-count"]').text()).toBe('–')
    expect(w.get('[data-testid="download-count"]').attributes('aria-label')).toBe(
      'count unavailable'
    )
    expect(w.get('[data-testid="like-count"]').text()).toBe('–')
    expect(w.get('button.like-btn').attributes('disabled')).toBeDefined()
  })

  it('likes, then takes the like back on a second click', async () => {
    likeExample.mockResolvedValue(undefined)
    unlikeExample.mockResolvedValue(undefined)
    const w = await mountCard(ex())
    await w.get('button.like-btn').trigger('click')
    await flushPromises()
    expect(likeExample).toHaveBeenCalledTimes(1)
    expect(likeExample).toHaveBeenCalledWith('operaton', 'examples', 'leave-request')
    const btn = w.get('button.like-btn')
    expect(btn.attributes('aria-pressed')).toBe('true')
    expect(btn.attributes('aria-disabled')).toBeUndefined()
    expect(btn.attributes('aria-label')).toBe('You liked Leave Request, 129 likes')
    expect(btn.attributes('title')).toBe('Click again to take back your like')
    await btn.trigger('click')
    await flushPromises()
    expect(likeExample).toHaveBeenCalledTimes(1)
    expect(unlikeExample).toHaveBeenCalledTimes(1)
    expect(unlikeExample).toHaveBeenCalledWith('operaton', 'examples', 'leave-request')
    expect(btn.attributes('aria-pressed')).toBe('false')
    expect(btn.attributes('aria-label')).toBe('Like Leave Request, 128 likes')
  })

  it('gives each card in one app its own describedby id', async () => {
    vi.resetModules()
    vi.doMock('@/generated/api', () => ({
      getExampleCounters,
      likeExample,
      unlikeExample,
      recordExampleInstall
    }))
    getExampleCounters.mockResolvedValue(available)
    const Card = (await import('../CatalogCard.vue')).default
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }]
    })
    const w = mount(
      { render: () => [h(Card, { example: ex() }), h(Card, { example: ex({ id: 'kafka' }) })] },
      { global: { plugins: [router] } }
    )
    await flushPromises()
    const ids = w.findAll('button.like-btn').map((b) => b.attributes('aria-describedby'))
    expect(ids).toHaveLength(2)
    expect(ids[0]).not.toBe(ids[1])
    expect(new Set(w.findAll('h3').map((h3) => h3.attributes('id'))).size).toBe(2)
  })
})

describe('CatalogCard call to action', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('examples emit download', async () => {
    const w = await mountCard(ex())
    expect(w.find('[data-testid="cta-tray"]').exists()).toBe(false)
    await w.get('[data-testid="cta-download"]').trigger('click')
    expect(w.emitted('download')).toHaveLength(1)
  })

  it('examples show a busy disabled button while downloading', async () => {
    const w = await mountCard(ex(), { downloadStatus: { state: 'downloading' } })
    const b = w.get('[data-testid="cta-download"]')
    expect(b.text()).toBe('Downloading…')
    expect(b.attributes('disabled')).toBeDefined()
    expect(b.attributes('aria-busy')).toBe('true')
  })

  it('examples show the error and emit retry', async () => {
    const w = await mountCard(ex(), { downloadStatus: { state: 'error', error: 'Rate limited' } })
    expect(w.get('[data-testid="download-error"]').text()).toBe('Rate limited')
    await w.get('[data-testid="cta-retry"]').trigger('click')
    expect(w.emitted('retry')).toHaveLength(1)
    expect(w.find('[data-testid="cta-download"]').exists()).toBe(false)
  })

  it('examples confirm a finished download', async () => {
    const w = await mountCard(ex(), { downloadStatus: { state: 'success' } })
    expect(w.get('[role="status"]').text()).toBe('Downloaded leave-request.zip ✓')
  })

  const connector = (over: Partial<Example> = {}) =>
    ex({
      id: 'kafka',
      title: 'Kafka',
      kind: 'connector',
      coordinates: [{ type: 'maven', name: 'io.x:kafka-connector', version: '1.0.0' }],
      ...over
    })

  it('maven extensions toggle in the project tray (aria-pressed)', async () => {
    const w = await mountCard(connector())
    const btn = w.get('[data-testid="cta-tray"]')
    expect(btn.text()).toBe('Add to project')
    expect(btn.attributes('aria-pressed')).toBe('false')
    await btn.trigger('click')
    expect(btn.text()).toBe('Added')
    expect(btn.attributes('aria-pressed')).toBe('true')
    const stored = JSON.parse(localStorage.getItem('operaton-starter.tray')!)
    expect(stored).toHaveLength(1)
    expect(stored[0].key).toBe('operaton/examples/kafka')
    await btn.trigger('click')
    expect(btn.text()).toBe('Add to project')
    expect(JSON.parse(localStorage.getItem('operaton-starter.tray')!)).toHaveLength(0)
  })

  it('non-maven extensions copy the snippet and record the install', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    recordExampleInstall.mockResolvedValue(undefined)
    const w = await mountCard(
      connector({
        id: 'go',
        kind: 'client-sdk',
        coordinates: [{ type: 'go', name: 'github.com/a/b' }]
      }),
      {
        counters: {
          available: true,
          counters: { 'operaton/examples/go': { likes: 0, downloads: 5 } }
        }
      }
    )
    expect(w.find('[data-testid="cta-tray"]').exists()).toBe(false)
    await w.get('[data-testid="cta-install"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('go get github.com/a/b')
    expect(recordExampleInstall).toHaveBeenCalledWith('operaton', 'examples', 'go')
    expect(w.get('[data-testid="cta-install"]').text()).toBe('Copied')
    expect(w.find('[data-testid="copy-failed"]').exists()).toBe(false)
    vi.unstubAllGlobals()
  })

  it('shows a visible message and does not record when the clipboard fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }
    })
    const w = await mountCard(
      connector({
        id: 'go',
        kind: 'client-sdk',
        coordinates: [{ type: 'go', name: 'github.com/a/b' }]
      })
    )
    await w.get('[data-testid="cta-install"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="copy-failed"]').text()).toContain("Couldn't copy to the clipboard")
    expect(w.get('[data-testid="cta-install"]').text()).toBe('Install')
    expect(recordExampleInstall).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('extensions without coordinates link to the details page', async () => {
    const w = await mountCard(connector({ coordinates: undefined }))
    expect(w.get('[data-testid="cta-details"]').attributes('href')).toBe(
      '/catalog/operaton/examples/kafka'
    )
  })
})
