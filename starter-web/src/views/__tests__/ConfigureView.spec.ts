import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { Ref } from 'vue'
import type { Example, Metadata, ProblemDetail, ProjectConfig } from '@/generated/types'
import { useProjectTray, trayItemFor } from '@/features/marketplace/useProjectTray'

const generateProjectMock = vi.fn()

vi.mock('@/generated/api', () => ({
  generateProject: (config: ProjectConfig) => generateProjectMock(config),
  previewTemplate: vi.fn().mockResolvedValue(null)
}))

const metadataState = vi.hoisted(() => ({
  examples: null as unknown,
  isLoading: null as unknown,
  error: null as unknown,
  reload: null as unknown
}))

vi.mock('@/composables/useMetadata', async () => {
  const { ref } = await import('vue')
  const data = ref({
    projectTypes: [
      {
        id: 'PROCESS_APPLICATION',
        displayName: 'Process Application',
        description: 'Embedded engine in Spring Boot',
        templateManifest: []
      },
      {
        id: 'PROCESS_ARCHIVE',
        displayName: 'Process Archive',
        description: 'Deployed to a shared engine',
        templateManifest: []
      },
      {
        id: 'DMN_PROJECT',
        displayName: 'DMN Project',
        description: 'Decision tables only',
        templateManifest: []
      }
    ],
    buildSystems: [],
    globalOptions: { javaVersions: { options: [17, 21, 25], default: 17 } },
    examples: []
  } as unknown as Metadata | null)
  const isLoading = ref(false)
  const error = ref<unknown>(null)
  const reload = vi.fn()
  metadataState.examples = data
  metadataState.isLoading = isLoading
  metadataState.error = error
  metadataState.reload = reload
  return { useMetadata: () => ({ data, isLoading, error, reload }) }
})

import ConfigureView from '../ConfigureView.vue'

async function mountAt(url: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/configure', component: ConfigureView },
      { path: '/catalog', component: { template: '<div/>' } }
    ]
  })
  await router.push(url)
  await router.isReady()
  const wrapper = mount(ConfigureView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

// ---- UI driver: the only place that knows the markup ----
const ui = {
  async type(w: VueWrapper, id: string) {
    await w
      .find(`[role="radiogroup"][aria-label="Project type"] [role="radio"][data-value="${id}"]`)
      .trigger('click')
  },
  async deployment(w: VueWrapper, id: string) {
    await w
      .find(
        `[role="radiogroup"][aria-label="Deployment target"] [role="radio"][data-value="${id}"]`
      )
      .trigger('click')
  },
  async build(w: VueWrapper, id: string) {
    await w
      .find(`[role="radiogroup"][aria-label="Build tool"] [role="radio"][data-value="${id}"]`)
      .trigger('click')
  },
  async java(w: VueWrapper, v: number) {
    await w
      .find(`[role="radiogroup"][aria-label="Java version"] [role="radio"][data-value="${v}"]`)
      .trigger('click')
  },
  async toggle(w: VueWrapper, label: string) {
    await w.find(`[role="switch"][aria-label="${label}"]`).trigger('click')
  },
  async updater(w: VueWrapper, id: string) {
    await w
      .find(
        `[role="radiogroup"][aria-label="Dependency updater"] [role="radio"][data-value="${id}"]`
      )
      .trigger('click')
  },
  async submit(w: VueWrapper) {
    await w.find('form').trigger('submit')
    await flushPromises()
  }
}

const meta = () => metadataState.examples as Ref<Metadata | null>
const metaLoading = () => metadataState.isLoading as Ref<boolean>
const metaError = () => metadataState.error as Ref<ProblemDetail | null>
let baseMetadata: Metadata | null = null
function setCatalog(examples: Example[] | null) {
  if (!baseMetadata) baseMetadata = meta().value
  meta().value = examples === null ? null : { ...baseMetadata!, examples }
}

beforeEach(() => {
  if (baseMetadata) meta().value = { ...baseMetadata, examples: [] }
  metaLoading().value = false
  metaError().value = null
  localStorage.clear()
  useProjectTray().clear()
  generateProjectMock.mockReset()
  generateProjectMock.mockResolvedValue(new Blob(['zip']))
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
  )
  HTMLAnchorElement.prototype.click = vi.fn()
})

type PT = 'PROCESS_APPLICATION' | 'PROCESS_ARCHIVE' | 'DMN_PROJECT'
type BS = 'MAVEN' | 'GRADLE_GROOVY' | 'GRADLE_KOTLIN'
type DU = 'RENOVATE' | 'DEPENDABOT' | undefined

// Expected objects were derived from the PRE-restyle ConfigureView/useProjectForm behaviour:
// `{ ...form }` passed to generate(), including the explicit `dependencyUpdater: undefined`
// key and `deploymentTarget` only for PROCESS_ARCHIVE; githubActions and dockerCompose forced false
// for archives (an archive cannot run on its own, so the generator adds no Docker files to it).
function expected(projectType: PT, buildSystem: BS, dependencyUpdater: DU): ProjectConfig {
  const base: ProjectConfig = {
    projectType,
    buildSystem,
    groupId: 'org.operaton.example',
    artifactId: 'my-process-app',
    projectName: 'My Process App',
    version: '1.0.0-SNAPSHOT',
    javaVersion: 21,
    dependencyUpdater,
    dockerCompose: projectType !== 'PROCESS_ARCHIVE',
    githubActions: projectType !== 'PROCESS_ARCHIVE'
  }
  if (projectType === 'PROCESS_ARCHIVE') base.deploymentTarget = 'TOMCAT'
  return base
}

describe('ConfigureView generated ProjectConfig (unchanged by restyle)', () => {
  const types: PT[] = ['PROCESS_APPLICATION', 'PROCESS_ARCHIVE', 'DMN_PROJECT']
  const builds: BS[] = ['MAVEN', 'GRADLE_GROOVY', 'GRADLE_KOTLIN']
  const updaters: DU[] = [undefined, 'RENOVATE', 'DEPENDABOT']

  for (const t of types) {
    for (const b of builds) {
      for (const u of updaters) {
        it(`${t} x ${b} x updater ${u ?? 'off'}`, async () => {
          const { wrapper } = await mountAt('/configure')
          await ui.type(wrapper, t)
          if (t === 'PROCESS_ARCHIVE') await ui.deployment(wrapper, 'TOMCAT')
          await ui.build(wrapper, b)
          await ui.java(wrapper, 21)
          if (t !== 'PROCESS_ARCHIVE') await ui.toggle(wrapper, 'Docker Compose')
          if (t !== 'PROCESS_ARCHIVE') await ui.toggle(wrapper, 'GitHub Actions')
          if (u) {
            await ui.toggle(wrapper, 'Dependency updates')
            if (u === 'DEPENDABOT') await ui.updater(wrapper, 'DEPENDABOT')
          }
          await ui.submit(wrapper)
          expect(generateProjectMock).toHaveBeenCalledTimes(1)
          expect(generateProjectMock.mock.calls[0][0]).toStrictEqual(expected(t, b, u))
          wrapper.unmount()
        })
      }
    }
  }
})

describe('ConfigureView query-string round trip (unchanged by restyle)', () => {
  const full = {
    projectType: 'PROCESS_ARCHIVE',
    buildSystem: 'GRADLE_KOTLIN',
    groupId: 'com.acme',
    artifactId: 'foo-bar',
    projectName: 'Foo Bar',
    javaVersion: '25',
    deploymentTarget: 'STANDALONE_ENGINE',
    dependencyUpdater: 'DEPENDABOT',
    dockerCompose: 'true',
    githubActions: 'false'
  }

  it('loads every field from the query and writes the same set back to the URL', async () => {
    const { wrapper, router } = await mountAt('/configure?' + new URLSearchParams(full).toString())
    await router.isReady()
    await flushPromises()
    // dockerCompose does not apply to a process archive, so the link is written back with it off
    expect(router.currentRoute.value.query).toEqual({
      ...full,
      dockerCompose: 'false',
      version: '1.0.0-SNAPSHOT'
    })
    await ui.submit(wrapper)
    expect(generateProjectMock.mock.calls[0][0]).toStrictEqual({
      projectType: 'PROCESS_ARCHIVE',
      buildSystem: 'GRADLE_KOTLIN',
      groupId: 'com.acme',
      artifactId: 'foo-bar',
      projectName: 'Foo Bar',
      version: '1.0.0-SNAPSHOT',
      javaVersion: 25,
      deploymentTarget: 'STANDALONE_ENGINE',
      dependencyUpdater: 'DEPENDABOT',
      dockerCompose: false,
      githubActions: false
    })
    wrapper.unmount()
  })

  it('editing a field updates the URL query', async () => {
    const { wrapper, router } = await mountAt('/configure')
    await ui.build(wrapper, 'GRADLE_GROOVY')
    await ui.java(wrapper, 25)
    await flushPromises()
    expect(router.currentRoute.value.query.buildSystem).toBe('GRADLE_GROOVY')
    expect(router.currentRoute.value.query.javaVersion).toBe('25')
    wrapper.unmount()
  })
})

describe('ConfigureView markup contract', () => {
  it('has a single h1 and a Progress nav with Type, Options, Download', async () => {
    const { wrapper } = await mountAt('/configure')
    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.find('h1').text()).toBe('Configure your project')
    const nav = wrapper.find('nav[aria-label="Progress"]')
    expect(nav.text()).toContain('Type')
    expect(nav.text()).toContain('Options')
    expect(nav.text()).toContain('Download')
    expect(nav.text()).toContain('(not yet)')
    wrapper.unmount()
  })

  it('marks Download done after a successful generate and resets on edit', async () => {
    const { wrapper } = await mountAt('/configure')
    await ui.submit(wrapper)
    expect(wrapper.find('nav[aria-label="Progress"]').text()).toContain('(done)')
    await ui.java(wrapper, 25)
    expect(wrapper.find('nav[aria-label="Progress"]').text()).toContain('(not yet)')
    wrapper.unmount()
  })

  it('keeps the project type editable when it does not come from the query', async () => {
    const { wrapper } = await mountAt('/configure')
    const radios = wrapper.findAll('[role="radiogroup"][aria-label="Project type"] [role="radio"]')
    expect(radios).toHaveLength(3)
    expect(radios.every((r) => r.attributes('aria-disabled') === undefined)).toBe(true)
    wrapper.unmount()
  })

  it('locks the project type when it comes from the query string', async () => {
    const { wrapper, router } = await mountAt('/configure?projectType=PROCESS_ARCHIVE')
    const group = wrapper.find('[role="radiogroup"][aria-label="Project type"]')
    expect(group.attributes('aria-disabled')).toBe('true')
    expect(group.attributes('aria-describedby')).toBe('projectType-locked')
    expect(wrapper.find('#projectType-locked').text()).toContain('cannot be changed')
    const radios = group.findAll('[role="radio"]')
    expect(radios.map((r) => r.attributes('aria-checked'))).toEqual(['false', 'true', 'false'])
    await radios[0].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.projectType).toBe('PROCESS_ARCHIVE')
    expect(radios[1].attributes('aria-checked')).toBe('true')
    wrapper.unmount()
  })

  it('"← Change" keeps other params, drops projectType and unlocks the selector', async () => {
    const { wrapper, router } = await mountAt(
      '/configure?projectType=PROCESS_ARCHIVE&groupId=org.acme&buildSystem=GRADLE_KOTLIN'
    )
    const link = wrapper.get('[data-testid="change-project-type"]')
    const href = link.attributes('href')!
    expect(href.startsWith('/configure?')).toBe(true)
    expect(href).not.toContain('projectType')
    expect(href).toContain('groupId=org.acme')
    expect(href).toContain('buildSystem=GRADLE_KOTLIN')
    await link.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/configure')
    expect(router.currentRoute.value.query.projectType).toBeUndefined()
    expect(router.currentRoute.value.query.groupId).toBe('org.acme')
    const group = wrapper.get('[role="radiogroup"][aria-label="Project type"]')
    expect(group.attributes('aria-disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('exposes extras as switches with aria-checked that follow the form', async () => {
    const { wrapper } = await mountAt('/configure')
    const sw = (label: string) => wrapper.find(`[role="switch"][aria-label="${label}"]`)
    expect(sw('Docker Compose').attributes('aria-checked')).toBe('false')
    expect(sw('GitHub Actions').attributes('aria-checked')).toBe('false')
    expect(sw('Dependency updates').attributes('aria-checked')).toBe('false')
    expect(wrapper.find('[aria-label="Dependency updater"]').exists()).toBe(false)
    await ui.toggle(wrapper, 'Dependency updates')
    expect(sw('Dependency updates').attributes('aria-checked')).toBe('true')
    expect(
      wrapper
        .find('[aria-label="Dependency updater"] [aria-checked="true"]')
        .attributes('data-value')
    ).toBe('RENOVATE')
    await ui.toggle(wrapper, 'Dependency updates')
    expect(sw('Dependency updates').attributes('aria-checked')).toBe('false')
    wrapper.unmount()
  })

  it('hides the GitHub Actions and Docker Compose switches for PROCESS_ARCHIVE and shows deployment target', async () => {
    const { wrapper } = await mountAt('/configure')
    await ui.type(wrapper, 'PROCESS_ARCHIVE')
    expect(wrapper.find('[role="switch"][aria-label="GitHub Actions"]').exists()).toBe(false)
    expect(wrapper.find('[role="switch"][aria-label="Docker Compose"]').exists()).toBe(false)
    expect(wrapper.find('[role="radiogroup"][aria-label="Deployment target"]').exists()).toBe(true)
    expect(wrapper.find('[role="alert"]').text()).toContain('Deployment target is required')
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('shows the derived package the way the generator computes it, and omits it when invalid', async () => {
    const { wrapper } = await mountAt('/configure?groupId=com.acme&artifactId=foo-bar-baz')
    expect(wrapper.find('code').text()).toBe('com.acme.foobarbaz')
    await wrapper.find('#artifactId').setValue('1bad')
    expect(wrapper.find('code').exists()).toBe(false)
    expect(wrapper.find('#artifactId-error').text()).toContain("letters, digits and '-'")
    expect(wrapper.find('#artifactId').attributes('aria-describedby')).toBe('artifactId-error')
    wrapper.unmount()
  })

  it('opens the More section when name or version is invalid', async () => {
    const { wrapper } = await mountAt('/configure')
    expect(wrapper.find('#identity-more').attributes('style')).toContain('display: none')
    await wrapper.find('#version').setValue('has space')
    expect(wrapper.find('#identity-more').attributes('style') ?? '').not.toContain('display: none')
    expect(wrapper.find('#version-error').exists()).toBe(true)
    wrapper.unmount()
  })

  it('maps the single build segmented control to the build system', async () => {
    const { wrapper } = await mountAt('/configure?buildSystem=GRADLE_KOTLIN')
    const checked = wrapper.find('[aria-label="Build tool"] [aria-checked="true"]')
    expect(checked.attributes('data-value')).toBe('GRADLE_KOTLIN')
    wrapper.unmount()
  })

  it('shows a generate error banner with the Problem Details title', async () => {
    generateProjectMock.mockRejectedValue({ title: 'Rate limit exceeded', status: 429 })
    const { wrapper } = await mountAt('/configure')
    await ui.submit(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toContain('Rate limit exceeded')
    expect(wrapper.find('nav[aria-label="Progress"]').text()).toContain('(not yet)')
    wrapper.unmount()
  })

  it('shows one-line hints on the type cards and keeps the full description reachable', async () => {
    const { wrapper } = await mountAt('/configure')
    const radios = wrapper.findAll('[role="radiogroup"][aria-label="Project type"] [role="radio"]')
    expect(radios[0].text()).toContain('Spring Boot, embedded engine')
    expect(radios[1].text()).toContain('WAR for a shared engine')
    expect(radios[2].text()).toContain('Decisions only')
    expect(radios[0].attributes('title')).toBe('Embedded engine in Spring Boot')
    expect(wrapper.find('#projectType-help').text()).toContain(
      'Process Archive: Deployed to a shared engine'
    )
    // the help header is rendered once (it was duplicated, giving two elements with one id)
    expect(wrapper.text().split('About the project types').length - 1).toBe(1)
    expect(wrapper.findAll('#projectType-help')).toHaveLength(1)
    wrapper.unmount()
  })
})

const amqp: Example = {
  id: 'amqp',
  title: 'AMQP connector',
  kind: 'connector',
  path: 'amqp',
  shortDescription: 'Send and receive AMQP messages',
  sourceRepo: 'kthoms/ext',
  coordinates: [
    { type: 'maven', name: 'io.github.kthoms:amqp-connector', version: '0.1.0' },
    {
      type: 'maven',
      name: 'io.github.kthoms:amqp-connector-spring-boot-starter',
      label: 'Spring Boot starter',
      version: '0.1.0'
    }
  ]
}
const metrics: Example = {
  id: 'metrics',
  title: 'Metrics plugin',
  kind: 'plugin',
  path: 'metrics',
  shortDescription: 'Engine metrics',
  sourceRepo: 'kthoms/ext',
  coordinates: [{ type: 'maven', name: 'org.x:metrics-plugin' }]
}
const sample: Example = {
  id: 'sample',
  title: 'Sample',
  kind: 'example',
  path: 'sample',
  shortDescription: 'An example',
  sourceRepo: 'kthoms/ext'
}

describe('ConfigureView Extensions section', () => {
  const section = (w: VueWrapper) => w.get('[data-testid="extensions-section"]')

  it('sits between Build and Extras with the card styling of its siblings', async () => {
    const { wrapper } = await mountAt('/configure')
    const headings = wrapper.findAll('form h2').map((h) => h.text())
    expect(headings).toEqual(['Project type', 'Identity', 'Build', 'Extensions', 'Extras'])
    expect(section(wrapper).classes()).toEqual(
      expect.arrayContaining(['bg-white', 'border', 'border-line', 'rounded-[14px]'])
    )
    wrapper.unmount()
  })

  it('shows the empty state with a link to the marketplace', async () => {
    setCatalog([amqp])
    const { wrapper } = await mountAt('/configure')
    const empty = section(wrapper).get('[data-testid="extensions-empty"]')
    expect(empty.text()).toContain('No extensions added')
    expect(empty.get('a').attributes('href')).toBe('/catalog')
    wrapper.unmount()
  })

  it('adds an extension with the keyboard and sends its dependency for the project type', async () => {
    setCatalog([amqp, metrics, sample])
    const { wrapper, router } = await mountAt('/configure')
    const input = section(wrapper).get('input[role="combobox"]')
    expect(input.attributes('aria-expanded')).toBe('false')
    await input.trigger('focus')
    expect(input.attributes('aria-expanded')).toBe('true')
    const listbox = section(wrapper).get(`#${input.attributes('aria-controls')}`)
    expect(listbox.attributes('role')).toBe('listbox')
    // examples are not offered
    expect(listbox.findAll('[role="option"]').map((o) => o.text())).toEqual([
      expect.stringContaining('AMQP connector'),
      expect.stringContaining('Metrics plugin')
    ])
    await input.setValue('amqp')
    await input.trigger('keydown', { key: 'ArrowDown' })
    const active = input.attributes('aria-activedescendant')!
    expect(wrapper.get(`#${active}`).attributes('aria-selected')).toBe('true')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    // Enter adds, it never submits the form
    expect(generateProjectMock).not.toHaveBeenCalled()
    const items = section(wrapper).findAll('[data-testid="extension-item"]')
    expect(items).toHaveLength(1)
    expect(items[0]!.text()).toContain('AMQP connector')
    expect(items[0]!.get('[data-testid="extension-artifact"]').text()).toBe(
      'amqp-connector-spring-boot-starter'
    )
    expect(router.currentRoute.value.query.extensions).toEqual(['kthoms/ext/amqp'])

    await ui.submit(wrapper)
    expect(generateProjectMock.mock.calls[0][0].dependencies).toEqual([
      'io.github.kthoms:amqp-connector-spring-boot-starter:0.1.0'
    ])
    wrapper.unmount()
  })

  it('changing the project type updates the chosen artifact and the request', async () => {
    setCatalog([amqp])
    useProjectTray().add(trayItemFor(amqp))
    const { wrapper } = await mountAt('/configure')
    await ui.type(wrapper, 'PROCESS_ARCHIVE')
    await ui.deployment(wrapper, 'TOMCAT')
    expect(section(wrapper).get('[data-testid="extension-artifact"]').text()).toBe('amqp-connector')
    await ui.submit(wrapper)
    expect(generateProjectMock.mock.calls[0][0].dependencies).toEqual([
      'io.github.kthoms:amqp-connector:0.1.0'
    ])
    wrapper.unmount()
  })

  it('keeps an item without a version visible with a note and does not send it', async () => {
    setCatalog([amqp, metrics])
    useProjectTray().add(trayItemFor(metrics))
    const { wrapper } = await mountAt('/configure')
    expect(section(wrapper).get('[data-testid="extension-note"]').text()).toBe(
      'no version in the catalog — add it to your build by hand'
    )
    await ui.submit(wrapper)
    expect('dependencies' in generateProjectMock.mock.calls[0][0]).toBe(false)
    wrapper.unmount()
  })

  it('removes an extension with an accessible × button', async () => {
    setCatalog([amqp])
    useProjectTray().add(trayItemFor(amqp))
    const { wrapper, router } = await mountAt('/configure')
    const remove = section(wrapper).get('button[aria-label="Remove AMQP connector"]')
    expect(remove.classes()).toEqual(expect.arrayContaining(['w-10', 'h-10']))
    await remove.trigger('click')
    await flushPromises()
    expect(section(wrapper).find('[data-testid="extension-item"]').exists()).toBe(false)
    expect(useProjectTray().items.value).toEqual([])
    expect(router.currentRoute.value.query.extensions).toBeUndefined()
    wrapper.unmount()
  })

  it('escape closes the list; no match shows a message', async () => {
    setCatalog([amqp])
    const { wrapper } = await mountAt('/configure')
    const input = section(wrapper).get('input[role="combobox"]')
    await input.setValue('zzz')
    expect(section(wrapper).get('[data-testid="extension-no-match"]').text()).toContain('zzz')
    await input.trigger('keydown', { key: 'Escape' })
    expect(input.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('opens a shared link with exactly its extensions', async () => {
    setCatalog([amqp, metrics])
    useProjectTray().add(trayItemFor(metrics))
    const { wrapper } = await mountAt('/configure?extensions=kthoms/ext/amqp')
    const items = section(wrapper).findAll('[data-testid="extension-item"]')
    expect(items.map((i) => i.text())).toEqual([expect.stringContaining('AMQP connector')])
    wrapper.unmount()
  })

  it('shows a busy state while the catalog loads', async () => {
    setCatalog(null)
    metaLoading().value = true
    const { wrapper } = await mountAt('/configure')
    expect(section(wrapper).get('[data-testid="extensions-loading"]').attributes('aria-busy')).toBe(
      'true'
    )
    expect(section(wrapper).find('input[role="combobox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the Problem Details once, on the page, and a retry in the section', async () => {
    setCatalog(null)
    metaError().value = { type: 'about:blank', title: 'Catalog unavailable', status: 503 }
    useProjectTray().add(trayItemFor(amqp))
    const { wrapper } = await mountAt('/configure')
    // the page-level banner carries the title; the section must not repeat it
    expect(wrapper.text().split('Catalog unavailable').length - 1).toBe(1)
    expect(section(wrapper).text()).not.toContain('Catalog unavailable')
    expect(section(wrapper).get('[data-testid="extensions-catalog-error"]').text()).toContain(
      "extensions can't be added"
    )
    await section(wrapper).get('[data-testid="extensions-retry"]').trigger('click')
    expect(metadataState.reload).toHaveBeenCalled()
    // the tray item stays listed, and generating is blocked instead of silently dropping it
    expect(section(wrapper).get('[data-testid="extension-item"]').text()).toContain(
      'AMQP connector'
    )
    expect(section(wrapper).get('[data-testid="extensions-error"]').text()).toContain(
      'catalog is not available'
    )
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})
