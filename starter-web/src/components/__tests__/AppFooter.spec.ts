import { afterEach, describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

async function mountFooter(version: string | undefined) {
  vi.resetModules()
  vi.stubEnv('VITE_APP_VERSION', version as string)
  const { default: AppFooter } = await import('../AppFooter.vue')
  return mount(AppFooter)
}

describe('AppFooter', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('shows name, version, license and trademark note', async () => {
    const wrapper = await mountFooter('1.2.0')
    expect(wrapper.get('[data-testid="footer-label"]').text()).toBe(
      'Operaton Starter 1.2.0 · Apache 2.0 · Logos are trademarks of their owners'
    )
  })

  it('strips qualifiers such as -SNAPSHOT from the version', async () => {
    const wrapper = await mountFooter('1.2.0-SNAPSHOT')
    expect(wrapper.get('[data-testid="footer-label"]').text()).toContain('Operaton Starter 1.2.0 ·')
  })

  it('shows only the project name without a version', async () => {
    const wrapper = await mountFooter('')
    expect(wrapper.get('[data-testid="footer-label"]').text()).toMatch(/^Operaton Starter ·/)
  })

  it('links operaton.org, docs and GitHub', async () => {
    const wrapper = await mountFooter('1.0.0')
    const hrefs = wrapper.findAll('a').map((a) => a.attributes('href'))
    expect(hrefs).toEqual([
      'https://operaton.org',
      'https://docs.operaton.org',
      'https://github.com/operaton/operaton-starter'
    ])
  })
})
