import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import FileTreePreview from '../FileTreePreview.vue'
import type { ProjectConfig, TemplateManifestEntry } from '@/generated/types'

const baseConfig: ProjectConfig = {
  projectType: 'PROCESS_APPLICATION',
  buildSystem: 'MAVEN',
  groupId: 'com.example',
  artifactId: 'my-app',
  projectName: 'My App',
  javaVersion: 17,
  dependencyUpdater: 'RENOVATE',
  dockerCompose: false,
  githubActions: false
}

const manifest: TemplateManifestEntry[] = [
  {
    path: 'pom.xml',
    condition: "buildSystem == 'MAVEN'",
    templateId: 'pom.xml.jte',
    previewContent: '<project>pom content</project>'
  },
  {
    path: 'src/main/java/{package}/Application.java',
    condition: null,
    templateId: 'Application.java.jte',
    previewContent: 'class Application {}'
  }
]

describe('FileTreePreview', () => {
  it('renders file tree', () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    expect(wrapper.text()).toContain('pom.xml')
  })

  it('preselects the build file when the tree loads', () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    expect(wrapper.findComponent({ name: 'FileContentPane' }).exists()).toBe(true)
    expect(wrapper.text()).toContain('pom content')
    const pom = wrapper.findAll('button').find((b) => b.text().includes('pom.xml'))!
    expect(pom.attributes('aria-current')).toBe('true')
  })

  it('shows the hint instead when there is no build file', () => {
    const noBuild = manifest.filter((m) => m.path !== 'pom.xml')
    const wrapper = mount(FileTreePreview, { props: { manifest: noBuild, config: baseConfig } })
    expect(wrapper.findComponent({ name: 'FileContentPane' }).exists()).toBe(false)
    expect(wrapper.text()).toContain('Select a file to preview')
  })

  it('moves the preselection to the new build file when the build system changes', async () => {
    const both: TemplateManifestEntry[] = [
      ...manifest,
      {
        path: 'build.gradle.kts',
        condition: "buildSystem == 'GRADLE_KOTLIN'",
        templateId: 'k.jte',
        previewContent: 'kts content'
      }
    ]
    const wrapper = mount(FileTreePreview, { props: { manifest: both, config: baseConfig } })
    expect(wrapper.text()).toContain('pom content')
    await wrapper.setProps({ config: { ...baseConfig, buildSystem: 'GRADLE_KOTLIN' } })
    expect(wrapper.text()).toContain('kts content')
    expect(wrapper.text()).not.toContain('pom content')
  })

  it('keeps a file the user picked when the config changes', async () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Application.java'))!
      .trigger('click')
    await wrapper.setProps({ config: { ...baseConfig, projectName: 'Other' } })
    expect(wrapper.text()).toContain('class Application {}')
    expect(wrapper.text()).not.toContain('pom content')
  })

  it('keeps file names on one line and the tree scrollable', () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    const btn = wrapper.findAll('button').find((b) => b.text().includes('Application.java'))!
    expect(btn.classes()).toContain('whitespace-nowrap')
    expect(wrapper.find('[role="tree"]').element.parentElement!.className).toContain(
      'overflow-auto'
    )
  })

  it('shows content pane after clicking a file node', async () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    // click pom.xml span
    const spans = wrapper.findAll('button')
    const pomSpan = spans.find((s) => s.text().includes('pom.xml'))
    await pomSpan!.trigger('click')
    expect(wrapper.findComponent({ name: 'FileContentPane' }).exists()).toBe(true)
  })

  it('displays selected file previewContent after click', async () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    const spans = wrapper.findAll('button')
    const pomSpan = spans.find((s) => s.text().includes('pom.xml'))
    await pomSpan!.trigger('click')
    expect(wrapper.text()).toContain('pom content')
  })

  it('updates content pane when a different file is selected', async () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    const spans = wrapper.findAll('button')
    const pomSpan = spans.find((s) => s.text().includes('pom.xml'))
    await pomSpan!.trigger('click')
    expect(wrapper.text()).toContain('pom content')
    // now click Application.java — content should switch
    const appSpan = wrapper.findAll('button').find((s) => s.text().includes('Application.java'))
    await appSpan!.trigger('click')
    expect(wrapper.text()).toContain('class Application {}')
    expect(wrapper.text()).not.toContain('pom content')
  })

  it('has persistent aria-live region so screen readers announce content changes', () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    expect(wrapper.find('[aria-live="polite"]').exists()).toBe(true)
  })

  it('selects file via Enter key', async () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    const spans = wrapper.findAll('button')
    const pomSpan = spans.find((s) => s.text().includes('pom.xml'))
    await pomSpan!.trigger('keydown', { key: 'Enter' })
    expect(wrapper.findComponent({ name: 'FileContentPane' }).exists()).toBe(true)
  })

  it('shows the artifact folder and file count in the header', () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    expect(wrapper.find('h2').text()).toBe('my-app/')
    expect(wrapper.text()).toContain('2 files')
  })

  it('highlights the selected file', async () => {
    const wrapper = mount(FileTreePreview, { props: { manifest, config: baseConfig } })
    const app = wrapper.findAll('button').find((b) => b.text().includes('Application.java'))!
    await app.trigger('click')
    expect(app.classes()).toContain('bg-primary')
    expect(app.attributes('aria-current')).toBe('true')
  })

  it('shows a message and next step when no files match', () => {
    const wrapper = mount(FileTreePreview, { props: { manifest: [], config: baseConfig } })
    expect(wrapper.text()).toContain('No files for this selection')
    expect(wrapper.text()).toContain('0 files')
  })

  it('is busy with a skeleton while loading', () => {
    const wrapper = mount(FileTreePreview, {
      props: { manifest: [], config: baseConfig, loading: true }
    })
    expect(wrapper.find('section').attributes('aria-busy')).toBe('true')
    expect(wrapper.text()).not.toContain('No files for this selection')
  })
})
