import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ProgressStrip from '../ProgressStrip.vue'
import SwitchRow from '../SwitchRow.vue'
import FieldHeader from '../FieldHeader.vue'
import ExtensionsSection from '../ExtensionsSection.vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { Example } from '@/generated/types'

describe('ProgressStrip', () => {
  it('is a labelled nav with an ordered list and text status for every step', () => {
    const w = mount(ProgressStrip, { props: { downloaded: false } })
    expect(w.get('nav').attributes('aria-label')).toBe('Progress')
    const items = w.findAll('li').filter((li) => li.text() !== '')
    expect(items.map((li) => li.text().replace(/\s+/g, ' '))).toEqual([
      '1 Type (in progress)',
      '2 Options (in progress)',
      '3 Download (not yet)'
    ])
  })
  it('marks Download done with a check once downloaded', () => {
    const w = mount(ProgressStrip, { props: { downloaded: true } })
    const last = w.findAll('li').at(-1)!
    expect(last.text()).toContain('✓')
    expect(last.text()).toContain('(done)')
    expect(last.text()).not.toContain('(not yet)')
  })
})

describe('SwitchRow', () => {
  const props = { id: 'gh', label: 'GitHub Actions', hint: 'CI workflow', modelValue: false }
  it('exposes a switch with name, description and checked state', () => {
    const w = mount(SwitchRow, { props })
    const sw = w.get('button[role="switch"]')
    expect(sw.attributes('aria-checked')).toBe('false')
    expect(sw.attributes('aria-label')).toBe('GitHub Actions')
    expect(sw.attributes('aria-describedby')).toBe('gh-hint')
    expect(w.get('#gh-hint').text()).toBe('CI workflow')
    expect(sw.attributes('type')).toBe('button')
  })
  it('reflects modelValue and emits the inverted value on click', async () => {
    const on = mount(SwitchRow, { props: { ...props, modelValue: true } })
    expect(on.get('button').attributes('aria-checked')).toBe('true')
    await on.get('button').trigger('click')
    expect(on.emitted('update:modelValue')).toEqual([[false]])
    const off = mount(SwitchRow, { props })
    await off.get('button').trigger('click')
    expect(off.emitted('update:modelValue')).toEqual([[true]])
  })
})

describe('FieldHeader', () => {
  it('renders a label bound to its input, and no help toggle without help', () => {
    const w = mount(FieldHeader, { props: { forId: 'gid', label: 'Group ID', helpId: 'gid-help' } })
    expect(w.get('label').attributes('for')).toBe('gid')
    expect(w.find('button').exists()).toBe(false)
    expect(w.find('[role="note"]').exists()).toBe(false)
  })
  it('renders a span (not a label) for a group heading', () => {
    const w = mount(FieldHeader, { props: { label: 'Build system', helpId: 'h' } })
    expect(w.find('label').exists()).toBe(false)
    expect(w.text()).toContain('Build system')
  })
  it('toggles help with aria-expanded/aria-controls', async () => {
    const w = mount(FieldHeader, {
      props: { forId: 'gid', label: 'Group ID', help: 'Reverse domain', helpId: 'gid-help' },
      attachTo: document.body
    })
    const btn = w.get('button')
    expect(btn.attributes('aria-label')).toBe('Help: Group ID')
    expect(btn.attributes('aria-controls')).toBe('gid-help')
    expect(btn.attributes('aria-expanded')).toBe('false')
    expect(w.get('#gid-help').isVisible()).toBe(false)
    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('true')
    expect(w.get('#gid-help').attributes('role')).toBe('note')
    expect(w.get('#gid-help').isVisible()).toBe(true)
    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('false')
  })
})

describe('ExtensionsSection', () => {
  const connector: Example = {
    id: 'amqp',
    title: 'AMQP connector with a very long name that has to wrap on a phone',
    kind: 'connector',
    path: 'amqp',
    shortDescription: 'AMQP',
    sourceRepo: 'o/r',
    coordinates: [{ type: 'maven', name: 'io.g:amqp-connector', version: '1.0.0' }]
  }
  function mountSection(props: Record<string, unknown> = {}) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }]
    })
    return mount(ExtensionsSection, {
      props: {
        extensions: [
          {
            key: 'o/r/amqp',
            title: connector.title,
            status: 'ok',
            artifactId: 'amqp-connector',
            gav: 'io.g:amqp-connector:1.0.0'
          }
        ],
        catalog: [connector, { ...connector, id: 'kafka', title: 'Kafka' }],
        loading: false,
        error: null,
        projectType: 'PROCESS_APPLICATION',
        ...props
      },
      global: { plugins: [router] },
      attachTo: document.body
    })
  }

  it('is a section named by its h2', () => {
    const w = mountSection()
    const section = w.get('section')
    expect(w.get(`#${section.attributes('aria-labelledby')}`).text()).toBe('Extensions')
    w.unmount()
  })

  it('names the remove buttons, gives them a 40px hit target and a visible focus ring', () => {
    const w = mountSection()
    const btn = w.get(`button[aria-label="Remove ${connector.title}"]`)
    expect(btn.attributes('type')).toBe('button')
    expect(btn.classes()).toEqual(
      expect.arrayContaining([
        'w-10',
        'h-10',
        'focus-visible:outline',
        'focus-visible:outline-primary'
      ])
    )
    // long titles wrap instead of overflowing
    expect(w.get('[data-testid="extension-item"] .break-words').exists()).toBe(true)
    w.unmount()
  })

  it('labels the combobox and wires it to its listbox', async () => {
    const w = mountSection()
    const input = w.get('input[role="combobox"]')
    expect(w.get(`label[for="${input.attributes('id')}"]`).text()).toBe('Add extension')
    expect(input.attributes('aria-autocomplete')).toBe('list')
    expect(input.attributes('aria-expanded')).toBe('false')
    const listbox = w.get(`#${input.attributes('aria-controls')}`)
    expect(listbox.attributes('role')).toBe('listbox')
    expect(listbox.attributes('aria-label')).toBe('Connectors and plugins')
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-expanded')).toBe('true')
    const options = listbox.findAll('[role="option"]')
    expect(options.map((o) => o.attributes('aria-selected'))).toEqual(['true'])
    expect(input.attributes('aria-activedescendant')).toBe(options[0]!.attributes('id'))
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect(input.attributes('aria-activedescendant')).toBe(options[0]!.attributes('id'))
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('add')![0]![0]).toMatchObject({ id: 'kafka' })
    expect(w.get('[role="status"]').text()).toBe('Kafka added')
    w.unmount()
  })

  it('points the combobox at the validation message', () => {
    const w = mountSection({ invalid: 'Too many' })
    const err = w.get('[data-testid="extensions-error"]')
    expect(err.attributes('role')).toBe('alert')
    expect(w.get('input[role="combobox"]').attributes('aria-describedby')).toBe(
      err.attributes('id')
    )
    w.unmount()
  })

  it('says why an item is not generated, in text (not only colour)', () => {
    const w = mountSection({
      extensions: [
        { key: 'o/r/x', title: 'X', status: 'starter-only', artifactId: 'x-spring-boot-starter' }
      ],
      projectType: 'PROCESS_ARCHIVE'
    })
    expect(w.get('[data-testid="extension-note"]').text()).toContain(
      'which a process archive cannot use'
    )
    w.unmount()
  })

  it('offers the marketplace when nothing is left to add', () => {
    const w = mountSection({ catalog: [connector] })
    const none = w.get('[data-testid="extensions-none-left"]')
    expect(none.text()).toContain('already added')
    expect(none.get('a').attributes('href')).toBe('/catalog')
    w.unmount()
  })
})
