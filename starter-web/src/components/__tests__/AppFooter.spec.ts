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

  it('separates project name and version with a space', async () => {
    const wrapper = await mountFooter('1.2.0')
    expect(wrapper.get('a').text()).toBe('operaton-starter 1.2.0')
  })

  it('strips qualifiers such as -SNAPSHOT from the version', async () => {
    const wrapper = await mountFooter('1.2.0-SNAPSHOT')
    expect(wrapper.get('a').text()).toBe('operaton-starter 1.2.0')
  })

  it('shows only the project name without a version', async () => {
    const wrapper = await mountFooter('')
    expect(wrapper.get('a').text()).toBe('operaton-starter')
  })
})
