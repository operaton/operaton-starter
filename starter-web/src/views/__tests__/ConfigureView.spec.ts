import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref } from 'vue'
import type { Metadata, ProjectConfig } from '@/generated/types'

const generateProjectMock = vi.fn()

vi.mock('@/generated/api', () => ({
  generateProject: (config: ProjectConfig) => generateProjectMock(config),
  previewTemplate: vi.fn().mockResolvedValue(null)
}))

vi.mock('@/composables/useMetadata', () => ({
  useMetadata: () => ({
    data: ref({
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
    } as unknown as Metadata),
    isLoading: ref(false),
    error: ref(null)
  })
}))

import ConfigureView from '../ConfigureView.vue'

async function mountAt(url: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/configure', component: ConfigureView }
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

beforeEach(() => {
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
// key and `deploymentTarget` only for PROCESS_ARCHIVE; githubActions forced false for archives.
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
    dockerCompose: true,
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
          await ui.toggle(wrapper, 'Docker Compose')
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
    expect(router.currentRoute.value.query).toEqual({ ...full, version: '1.0.0-SNAPSHOT' })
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
      dockerCompose: true,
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

  it('hides the GitHub Actions switch for PROCESS_ARCHIVE and shows deployment target', async () => {
    const { wrapper } = await mountAt('/configure')
    await ui.type(wrapper, 'PROCESS_ARCHIVE')
    expect(wrapper.find('[role="switch"][aria-label="GitHub Actions"]').exists()).toBe(false)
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
    expect(wrapper.find('#artifactId-error').text()).toContain('letters, numbers, and hyphens')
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
