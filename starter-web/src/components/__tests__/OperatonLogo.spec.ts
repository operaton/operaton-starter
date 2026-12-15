import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import OperatonLogo from '../OperatonLogo.vue'

describe('OperatonLogo', () => {
  it('is one currentColor path named Operaton, cropped to the artwork', () => {
    const w = mount(OperatonLogo)
    const svg = w.get('svg')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toBe('Operaton')
    expect(svg.attributes('aria-hidden')).toBeUndefined()
    expect(svg.attributes('fill')).toBe('currentColor')
    expect(svg.attributes('viewBox')).toBe('64 40 874 922')
    expect(svg.findAll('path')).toHaveLength(1)
    expect(svg.get('path').attributes('fill')).toBeUndefined()
    // no size: CSS sizes it
    expect(svg.attributes('width')).toBeUndefined()
  })

  it('hides itself when decorative and keeps the aspect ratio for a size', () => {
    const w = mount(OperatonLogo, { props: { decorative: true, size: 87.4 } })
    const svg = w.get('svg')
    expect(svg.attributes('role')).toBeUndefined()
    expect(svg.attributes('aria-label')).toBeUndefined()
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.attributes('width')).toBe('87.4')
    expect(svg.attributes('height')).toBe('92')
  })
})
