import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { Example, ProblemDetail } from '@/generated/types'
import type { TrayDependency } from '@/features/marketplace/useProjectTray'
import ExtensionsSection from '../ExtensionsSection.vue'

const entry = (id: string, title: string, extra: Partial<Example> = {}): Example => ({
  id,
  title,
  kind: 'connector',
  path: id,
  shortDescription: `${title} description`,
  sourceRepo: 'o/r',
  coordinates: [{ type: 'maven', name: `io.g:${id}`, version: '1.0.0' }],
  ...extra
})
const alpha = entry('alpha', 'Alpha connector')
const beta = entry('beta', 'Beta connector')
const gamma = entry('gamma', 'Gamma connector')

const dep = (e: Example): TrayDependency => ({
  key: `${e.sourceRepo}/${e.id}`,
  title: e.title,
  status: 'ok',
  artifactId: e.id,
  gav: `io.g:${e.id}:1.0.0`
})

type Props = {
  extensions: TrayDependency[]
  catalog: Example[] | null
  loading: boolean
  error: ProblemDetail | null
  projectType: 'PROCESS_APPLICATION'
  invalid?: string
}

let wrapper: VueWrapper | null = null
let submitted = 0
// what the parent's tray holds after a remove event (set by the remove tests)
let afterRemove: TrayDependency[] = []
let form: HTMLFormElement

async function mountSection(overrides: Partial<Props> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/catalog', component: { template: '<div/>' } }
    ]
  })
  await router.push('/')
  await router.isReady()
  wrapper = mount(ExtensionsSection, {
    props: {
      extensions: [],
      catalog: [alpha, beta, gamma],
      loading: false,
      error: null,
      projectType: 'PROCESS_APPLICATION',
      ...overrides,
      // like ConfigureView: the remove event updates the tray in the same tick
      onRemove: () => void wrapper!.setProps({ extensions: afterRemove })
    },
    global: { plugins: [router] },
    attachTo: form
  })
  await flushPromises()
  return wrapper
}

const searchEl = () => form.querySelector<HTMLInputElement>('[data-testid="extension-search"]')!
const optionTitles = (w: VueWrapper) =>
  w.findAll('[data-testid="extension-option"]').map((o) => o.text())

async function press(key: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  searchEl().dispatchEvent(event)
  await flushPromises()
  return event
}

beforeEach(() => {
  submitted = 0
  form = document.createElement('form')
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    submitted++
  })
  document.body.appendChild(form)
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  form.remove()
})

describe('ExtensionsSection add combobox', () => {
  it('Enter selects the active option and emits add', async () => {
    const w = await mountSection()
    searchEl().focus()
    await flushPromises()
    await press('ArrowDown')
    const event = await press('Enter')
    expect(event.defaultPrevented).toBe(true)
    expect(w.emitted('add')).toEqual([[alpha]])
    expect(searchEl().value).toBe('')
  })

  it('Enter with no active option does not submit the surrounding form', async () => {
    const w = await mountSection()
    searchEl().focus()
    await flushPromises()
    const event = await press('Enter')
    expect(event.defaultPrevented).toBe(true)
    expect(w.emitted('add')).toBeUndefined()
    expect(submitted).toBe(0)
  })

  it('Escape closes the list first, then clears the query', async () => {
    const w = await mountSection()
    const input = w.find<HTMLInputElement>('[data-testid="extension-search"]')
    await input.setValue('beta')
    expect(searchEl().getAttribute('aria-expanded')).toBe('true')
    await press('Escape')
    expect(searchEl().getAttribute('aria-expanded')).toBe('false')
    expect(searchEl().value).toBe('beta')
    await press('Escape')
    expect(searchEl().value).toBe('')
  })

  it('ArrowDown and ArrowUp wrap around the options', async () => {
    const w = await mountSection()
    searchEl().focus()
    await flushPromises()
    const active = () => searchEl().getAttribute('aria-activedescendant')
    const ids = w.findAll('[data-testid="extension-option"]').map((o) => o.attributes('id'))
    expect(ids).toHaveLength(3)
    await press('ArrowDown')
    expect(active()).toBe(ids[0])
    await press('ArrowUp')
    expect(active()).toBe(ids[2])
    await press('ArrowDown')
    expect(active()).toBe(ids[0])
  })

  it('choosing an option with the mouse emits add', async () => {
    const w = await mountSection()
    await w.find('[data-testid="extension-search"]').trigger('focus')
    await w.findAll('[data-testid="extension-option"]')[1]!.trigger('click')
    expect(w.emitted('add')).toEqual([[beta]])
    expect(w.get('[data-testid="extensions-status"]').text()).toBe('Beta connector added')
  })

  it('lists only entries that are not added yet, sorted by title', async () => {
    const w = await mountSection({ extensions: [dep(beta)] })
    await w.find('[data-testid="extension-search"]').trigger('focus')
    expect(optionTitles(w)).toHaveLength(2)
    expect(optionTitles(w)[0]).toContain('Alpha')
    expect(optionTitles(w)[1]).toContain('Gamma')
  })

  it('shows a no-match message for a query without results', async () => {
    const w = await mountSection()
    await w.get('[data-testid="extension-search"]').setValue('zzz')
    expect(w.get('[data-testid="extension-no-match"]').text()).toContain('zzz')
    expect(searchEl().getAttribute('aria-expanded')).toBe('false')
  })

  it('searches only the fields a manifest has (no shortDescription does not throw)', async () => {
    const bare = { ...entry('bare', 'Bare connector') } as Partial<Example>
    delete bare.shortDescription
    const w = await mountSection({ catalog: [bare as Example, alpha] })
    await w.get('[data-testid="extension-search"]').setValue('bare')
    expect(optionTitles(w)).toHaveLength(1)
    expect(optionTitles(w)[0]).toContain('Bare connector')
  })

  it('says so when every connector is already added', async () => {
    const w = await mountSection({ catalog: [alpha], extensions: [dep(alpha)] })
    expect(w.get('[data-testid="extensions-none-left"]').text()).toContain('already added')
    expect(w.find('[data-testid="extension-search"]').exists()).toBe(false)
  })

  it('says so when the marketplace has nothing to add', async () => {
    const w = await mountSection({ catalog: [] })
    expect(w.get('[data-testid="extensions-none-left"]').text()).toContain(
      'no connectors or plugins'
    )
  })

  it('shows a busy loading state while the catalog loads', async () => {
    const w = await mountSection({ catalog: null, loading: true })
    const loading = w.get('[data-testid="extensions-loading"]')
    expect(loading.attributes('aria-busy')).toBe('true')
    expect(w.find('[data-testid="extension-search"]').exists()).toBe(false)
  })
})

describe('ExtensionsSection remove', () => {
  const three = () => [dep(alpha), dep(beta), dep(gamma)]
  const removeButtons = () => [
    ...form.querySelectorAll<HTMLButtonElement>('[data-testid="extension-item"] button')
  ]

  async function removeAt(w: VueWrapper, i: number, remaining: TrayDependency[]) {
    afterRemove = remaining
    removeButtons()[i]!.focus()
    await w.findAll('[data-testid="extension-item"] button')[i]!.trigger('click')
    await flushPromises()
    expect(w.emitted('remove')![0]).toEqual([three()[i]!.key])
  }

  it('moves focus to the next item remove button', async () => {
    const w = await mountSection({ extensions: three() })
    await removeAt(w, 1, [dep(alpha), dep(gamma)])
    expect(document.activeElement).toBe(removeButtons()[1])
    expect(removeButtons()[1]!.getAttribute('aria-label')).toBe('Remove Gamma connector')
  })

  it('moves focus to the previous item when the last one is removed', async () => {
    const w = await mountSection({ extensions: three() })
    await removeAt(w, 2, [dep(alpha), dep(beta)])
    expect(document.activeElement).toBe(removeButtons()[1])
    expect(removeButtons()[1]!.getAttribute('aria-label')).toBe('Remove Beta connector')
  })

  it('moves focus to the search field when the tray becomes empty', async () => {
    const w = await mountSection({ extensions: [dep(alpha)] })
    await removeAt(w, 0, [])
    expect(document.activeElement).toBe(searchEl())
  })

  it('moves focus to the empty-state link when the tray is empty and no search field is shown', async () => {
    const w = await mountSection({ extensions: [dep(alpha)], catalog: null, loading: true })
    await removeAt(w, 0, [])
    expect(document.activeElement?.tagName).toBe('A')
    expect(document.activeElement?.textContent).toContain('browse the marketplace')
  })
})
