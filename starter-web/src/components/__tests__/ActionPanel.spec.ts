import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ActionPanel from '../ActionPanel.vue'
import type { ProjectConfig } from '@/generated/types'

const config: ProjectConfig = {
  projectType: 'PROCESS_APPLICATION',
  buildSystem: 'GRADLE_KOTLIN',
  groupId: 'com.example',
  artifactId: 'my-app',
  projectName: "Bob's App",
  version: '1.0.0',
  javaVersion: 21,
  dependencyUpdater: 'RENOVATE',
  dockerCompose: true,
  githubActions: false
}

function mountPanel(overrides: Record<string, unknown> = {}) {
  return mount(ActionPanel, {
    props: { config, isValid: true, formId: 'f', typeLabel: 'Process Application', ...overrides }
  })
}
const byText = (w: ReturnType<typeof mountPanel>, t: string) =>
  w.findAll('button').find((b) => b.text().includes(t))!

describe('ActionPanel', () => {
  const writeText = vi.fn()
  beforeEach(() => {
    writeText.mockReset()
    writeText.mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })

  it('shows the summary', () => {
    expect(mountPanel().text()).toContain('Process Application · Gradle · Kotlin · Java 21')
  })

  it('copies the shareable link and confirms', async () => {
    const w = mountPanel()
    await byText(w, 'Share link').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledOnce()
    const url = new URL(writeText.mock.calls[0][0])
    expect(url.pathname).toBe('/configure')
    expect(url.searchParams.get('buildSystem')).toBe('GRADLE_KOTLIN')
    expect(w.find('[role="status"]').text()).toBe('Link copied')
  })

  it('shares the tray keys as repeatable extensions, never the derived dependencies', async () => {
    const w = mountPanel({
      config: { ...config, dependencies: ['io.g:a:1.0'] },
      extensionKeys: ['o/r/a', 'o/r/b']
    })
    await byText(w, 'Share link').trigger('click')
    await flushPromises()
    const url = new URL(writeText.mock.calls[0][0])
    expect(url.searchParams.getAll('extensions')).toEqual(['o/r/a', 'o/r/b'])
    expect(url.searchParams.has('dependencies')).toBe(false)
  })

  it('shows visible feedback when copying the link fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    writeText.mockRejectedValue(new Error('denied'))
    const w = mountPanel()
    await byText(w, 'Share link').trigger('click')
    await flushPromises()
    expect(w.find('[role="status"]').text()).toContain('Could not copy the link: denied')
  })

  it('copies a CLI command with the form values', async () => {
    const w = mountPanel()
    await byText(w, 'Copy CLI command').trigger('click')
    await flushPromises()
    const cmd = writeText.mock.calls[0][0] as string
    expect(cmd).toContain('npx operaton-starter')
    expect(cmd).toContain('--buildSystem GRADLE_KOTLIN')
    expect(cmd).toContain("--projectName 'Bob'\\''s App'")
    expect(cmd).toContain('--dependencyUpdater RENOVATE')
    expect(cmd).toContain('--dockerCompose')
    expect(cmd).toContain('--githubActions false')
    expect(w.find('[role="status"]').text()).toBe(
      'CLI command copied. The CLI has no option for the version; the generated project uses 1.0.0-SNAPSHOT.'
    )
  })

  it('shows no notice when the version is the CLI default and an updater is set', async () => {
    const w = mountPanel({ config: { ...config, version: '1.0.0-SNAPSHOT' } })
    await byText(w, 'Copy CLI command').trigger('click')
    await flushPromises()
    expect(w.find('[role="status"]').text()).toBe('CLI command copied')
  })

  it('lists both notices when version and updater are not reproducible', async () => {
    const w = mountPanel({ config: { ...config, dependencyUpdater: undefined } })
    await byText(w, 'Copy CLI command').trigger('click')
    await flushPromises()
    const text = w.find('[role="status"]').text()
    expect(text).toContain('dependency updater')
    expect(text).toContain('no option for the version')
  })

  it('refuses the CLI command for DMN projects with visible feedback', async () => {
    const w = mountPanel({ config: { ...config, projectType: 'DMN_PROJECT' } })
    await byText(w, 'Copy CLI command').trigger('click')
    await flushPromises()
    expect(writeText).not.toHaveBeenCalled()
    expect(w.find('[role="status"]').text()).toContain('does not support DMN')
  })

  it('Download ZIP submits the form by id and is disabled when invalid or generating', () => {
    const ok = byText(mountPanel(), 'Download ZIP')
    expect(ok.attributes('type')).toBe('submit')
    expect(ok.attributes('form')).toBe('f')
    expect(ok.attributes('disabled')).toBeUndefined()
    const invalid = mountPanel({ isValid: false })
    expect(byText(invalid, 'Download ZIP').attributes('disabled')).toBeDefined()
    expect(invalid.text()).toContain('Fix the highlighted fields')
    const busy = mountPanel({ isGenerating: true })
    const b = byText(busy, 'Generating')
    expect(b.attributes('aria-busy')).toBe('true')
    expect(b.attributes('disabled')).toBeDefined()
  })
})
