import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import OptionGroup from '../OptionGroup.vue'

const options = [
  { value: 'a', label: 'A', hint: 'first' },
  { value: 'b', label: 'B' },
  { value: 'c', label: 'C' }
]

describe('OptionGroup', () => {
  it('renders a radiogroup with roving tabindex and aria-checked', () => {
    const w = mount(OptionGroup, {
      props: { label: 'L', options, modelValue: 'b', variant: 'chips' }
    })
    expect(w.find('[role="radiogroup"]').attributes('aria-label')).toBe('L')
    const r = w.findAll('[role="radio"]')
    expect(r.map((x) => x.attributes('aria-checked'))).toEqual(['false', 'true', 'false'])
    expect(r.map((x) => x.attributes('tabindex'))).toEqual(['-1', '0', '-1'])
  })

  it('puts the tab stop on the first option when nothing is selected', () => {
    const w = mount(OptionGroup, {
      props: { label: 'L', options, modelValue: null, variant: 'chips' }
    })
    expect(w.findAll('[role="radio"]').map((x) => x.attributes('tabindex'))).toEqual([
      '0',
      '-1',
      '-1'
    ])
  })

  it('selects with click and arrow keys (wrapping)', async () => {
    const w = mount(OptionGroup, {
      props: { label: 'L', options, modelValue: 'c', variant: 'segmented' }
    })
    const r = w.findAll('[role="radio"]')
    await r[0].trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['a'])
    await r[2].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')![1]).toEqual(['a'])
    await r[0].trigger('keydown', { key: 'ArrowLeft' })
    expect(w.emitted('update:modelValue')![2]).toEqual(['c'])
  })

  it('shows hints on cards', () => {
    const w = mount(OptionGroup, {
      props: { label: 'L', options, modelValue: 'a', variant: 'cards' }
    })
    expect(w.text()).toContain('first')
  })

  it('ignores input when locked but stays in the tab order', async () => {
    const w = mount(OptionGroup, {
      props: { label: 'L', options, modelValue: 'b', variant: 'cards', locked: true }
    })
    await w.findAll('[role="radio"]')[0].trigger('click')
    await w.findAll('[role="radio"]')[1].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.find('[role="radiogroup"]').attributes('aria-disabled')).toBe('true')
    expect(w.findAll('[role="radio"]')[1].attributes('tabindex')).toBe('0')
  })
})
