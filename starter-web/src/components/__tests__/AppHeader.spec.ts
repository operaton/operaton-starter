import { describe, it, expect, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import AppHeader from '../AppHeader.vue'

const stub = { template: '<div/>' }
function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: stub },
      { path: '/catalog', component: stub },
      { path: '/catalog/:owner/:repo/:id', component: stub },
      { path: '/configure', component: stub }
    ]
  })
}

async function mountAt(url: string, showSearch = false) {
  const router = makeRouter()
  await router.push(url)
  await router.isReady()
  const wrapper = mount(AppHeader, { props: { showSearch }, global: { plugins: [router] } })
  return { wrapper, router }
}

describe('AppHeader', () => {
  beforeEach(() => document.body.replaceChildren())

  it('renders the brand linking home', async () => {
    const { wrapper } = await mountAt('/')
    const brand = wrapper.get('a[aria-label="Operaton Starter home"]')
    expect(brand.attributes('href')).toBe('/')
    expect(brand.text()).toBe('Operaton Starter')
  })

  it('has a Main nav with Marketplace, Examples and Docs', async () => {
    const { wrapper } = await mountAt('/')
    const nav = wrapper.get('nav[aria-label="Main"]')
    const links = nav.findAll('a')
    expect(links.map((l) => l.text())).toEqual(['Marketplace', 'Examples', 'Docs'])
    expect(links[0]!.attributes('href')).toBe('/catalog')
    expect(links[1]!.attributes('href')).toBe('/catalog?kind=example')
    expect(links[2]!.attributes('href')).toBe('https://docs.operaton.org')
  })

  it('marks Marketplace active on /catalog and Examples active with kind=example', async () => {
    const a = await mountAt('/catalog')
    const [m1, e1] = a.wrapper.get('nav').findAll('a')
    expect(m1!.attributes('aria-current')).toBe('page')
    expect(e1!.attributes('aria-current')).toBeUndefined()
    const b = await mountAt('/catalog?kind=example')
    const [m2, e2] = b.wrapper.get('nav').findAll('a')
    expect(m2!.attributes('aria-current')).toBeUndefined()
    expect(e2!.attributes('aria-current')).toBe('page')
    expect(e2!.classes()).toContain('bg-tint')
  })

  it('has no active link outside the catalog', async () => {
    const { wrapper } = await mountAt('/configure')
    expect(wrapper.findAll('nav a[aria-current]')).toHaveLength(0)
  })

  it('links New project and GitHub with accessible names', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.get('a[href="/configure"]').text()).toBe('New project')
    // icon-only below sm: the accessible name comes from aria-label
    expect(wrapper.get('a[href="/configure"]').attributes('aria-label')).toBe('New project')
    expect(wrapper.get('a[aria-label="Operaton Starter on GitHub"]').attributes('href')).toBe(
      'https://github.com/operaton/operaton-starter'
    )
  })

  it('hides the search by default', async () => {
    const { wrapper } = await mountAt('/')
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
  })

  it('navigates to /catalog?q= on search submit', async () => {
    const { wrapper, router } = await mountAt('/', true)
    await wrapper.get('input[type="search"]').setValue('  kafka ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/catalog?q=kafka')
  })

  it('navigates to bare /catalog for an empty search', async () => {
    const { wrapper, router } = await mountAt('/', true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/catalog')
  })

  it('merges q into the current catalog query and removes it when empty', async () => {
    const { wrapper, router } = await mountAt(
      '/catalog?kind=connector&runtime=Quarkus&sort=likes',
      true
    )
    await wrapper.get('input[type="search"]').setValue('kafka')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({
      kind: 'connector',
      runtime: 'Quarkus',
      sort: 'likes',
      q: 'kafka'
    })
    await wrapper.get('input[type="search"]').setValue('  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({
      kind: 'connector',
      runtime: 'Quarkus',
      sort: 'likes'
    })
  })

  it('shows the current q on the catalog and follows navigation', async () => {
    const { wrapper, router } = await mountAt('/catalog?q=jira', true)
    const input = wrapper.get('input[type="search"]')
    expect((input.element as HTMLInputElement).value).toBe('jira')
    await router.push('/catalog?q=slack')
    await flushPromises()
    expect((input.element as HTMLInputElement).value).toBe('slack')
    await router.push('/configure')
    await flushPromises()
    expect((input.element as HTMLInputElement).value).toBe('')
  })
})
