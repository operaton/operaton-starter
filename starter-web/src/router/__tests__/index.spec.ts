import { describe, it, expect } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import router from '../index'

function loc(path: string): RouteLocationNormalized {
  return router.resolve(path)
}
type ScrollFn = (
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  saved: { left: number; top: number } | null
) => unknown
const scrollBehavior = router.options.scrollBehavior as unknown as ScrollFn

describe('router', () => {
  it('names the four routes', () => {
    const names = router
      .getRoutes()
      .map((r) => r.name)
      .filter(Boolean)
    expect(names.sort()).toEqual(['catalog', 'configure', 'detail', 'home'])
  })

  it('resolves the detail route with params', () => {
    const r = loc('/catalog/op/ext/kafka')
    expect(r.name).toBe('detail')
    expect(r.params).toMatchObject({ owner: 'op', repo: 'ext', id: 'kafka' })
    expect(r.meta.headerSearch).toBe(true)
  })

  it('shows the header search only on catalog and detail', () => {
    expect(loc('/catalog').meta.headerSearch).toBe(true)
    expect(loc('/').meta.headerSearch).toBeUndefined()
    expect(loc('/configure').meta.headerSearch).toBeUndefined()
  })

  it.each(['/gallery', '/gallery/foo', '/nope', '/catalog/only/two', '/configure/extra'])(
    'redirects unknown path %s to home',
    async (path) => {
      await router.push(path)
      expect(router.currentRoute.value.name).toBe('home')
      expect(router.currentRoute.value.fullPath).toBe('/')
    }
  )

  it('lazy-loads catalog, detail and configure but keeps home eager', () => {
    const byName = (n: string) => router.getRoutes().find((r) => r.name === n)!
    expect(typeof byName('catalog').components!.default).toBe('function')
    expect(typeof byName('detail').components!.default).toBe('function')
    expect(typeof byName('configure').components!.default).toBe('function')
    expect(typeof byName('home').components!.default).toBe('object')
  })

  describe('scrollBehavior', () => {
    it('restores the saved position (back/forward)', () => {
      const saved = { left: 0, top: 420 }
      expect(scrollBehavior(loc('/catalog'), loc('/'), saved)).toBe(saved)
    })
    it('keeps the scroll position when only the query changes on the same path', () => {
      expect(scrollBehavior(loc('/catalog?q=a'), loc('/catalog?q=b'), null)).toBe(false)
    })
    it('scrolls to top on navigation to another path', () => {
      expect(scrollBehavior(loc('/catalog'), loc('/'), null)).toEqual({ top: 0 })
      expect(scrollBehavior(loc('/catalog/a/b/c'), loc('/catalog'), null)).toEqual({ top: 0 })
    })
  })
})
