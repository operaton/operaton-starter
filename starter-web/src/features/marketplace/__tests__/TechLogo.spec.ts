import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import TechLogo from '../TechLogo.vue'
import { techLogoKeys, logoForKey, luminance, tileSurface, type TechIcon } from '../techLogos'

// Surface colors the logos are drawn on: the white card/detail preview tile, the light tile
// (tailwind `tile`) and the dark tile (tailwind `tile.dark`).
const LIGHT_SURFACES = ['FFFFFF', 'F4F6FA']
const DARK_SURFACES = ['1E2433']
// Below this contrast ratio a logo is practically invisible on its surface.
const MIN_CONTRAST = 1.5

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function fillOf(icon: TechIcon, surface: 'light' | 'dark', mono = false): string {
  const w = mount(TechLogo, { props: { icon, surface, mono } })
  const fill = w.get('svg').attributes('fill')
  expect(fill).toMatch(/^#[0-9A-Fa-f]{6}$/)
  return fill!.slice(1)
}

const icons = techLogoKeys.map((k) => [k, logoForKey(k)!] as const)

describe('TechLogo stays visible on its surface (every logo in the table)', () => {
  it.each(icons)('%s on a light surface', (_key, icon) => {
    const fill = fillOf(icon, 'light')
    for (const s of LIGHT_SURFACES) expect(contrast(fill, s)).toBeGreaterThanOrEqual(MIN_CONTRAST)
  })

  it.each(icons)('%s on its strip tile', (_key, icon) => {
    const surface = tileSurface(icon)
    const fill = fillOf(icon, surface)
    for (const s of surface === 'dark' ? DARK_SURFACES : LIGHT_SURFACES) {
      expect(contrast(fill, s)).toBeGreaterThanOrEqual(MIN_CONTRAST)
    }
  })
})

describe('TechLogo fill', () => {
  it('draws the near-black Kafka logo in its brand color on a light surface', () => {
    const kafka = logoForKey('history-kafka')!
    expect(fillOf(kafka, 'light')).toBe(kafka.hex)
  })

  it('turns the near-black Kafka logo white on a dark surface', () => {
    expect(fillOf(logoForKey('kafka')!, 'dark')).toBe('FFFFFF')
  })

  it('mono is always white', () => {
    expect(fillOf(logoForKey('postgres')!, 'light', true)).toBe('FFFFFF')
  })
})
