import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ProgressStrip from '../ProgressStrip.vue'
import SwitchRow from '../SwitchRow.vue'
import FieldHeader from '../FieldHeader.vue'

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
