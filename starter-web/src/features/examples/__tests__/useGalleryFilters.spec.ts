import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import {
  useGalleryFilters,
  filtersFromQuery,
  filtersToQuery,
  filterExamples,
  emptyFilters
} from '../useGalleryFilters'
import type { Example } from '@/generated/types'

function makeExample(overrides: Partial<Example> = {}): Example {
  return {
    id: 'example-1',
    title: 'Example',
    path: 'example',
    shortDescription: 'A short description',
    ...overrides
  }
}

describe('useGalleryFilters', () => {
  it('returns all examples when no filters applied', () => {
    const examples = ref([
      makeExample({ id: 'ex1', title: 'Spring Boot' }),
      makeExample({ id: 'ex2', title: 'Quarkus' })
    ])
    const { filteredExamples } = useGalleryFilters(examples)
    expect(filteredExamples.value.length).toBe(2)
  })

  it('filters by free-text query in title', () => {
    const examples = ref([
      makeExample({ id: 'ex1', title: 'Spring Boot Example' }),
      makeExample({ id: 'ex2', title: 'Quarkus Example' })
    ])
    const { filteredExamples, setQuery } = useGalleryFilters(examples)
    setQuery('Spring')
    expect(filteredExamples.value.length).toBe(1)
    expect(filteredExamples.value[0].id).toBe('ex1')
  })

  it('filters by free-text query in description', async () => {
    const examples = ref([
      makeExample({
        id: 'ex1',
        title: 'Example 1',
        shortDescription: 'Microservices architecture'
      }),
      makeExample({
        id: 'ex2',
        title: 'Example 2',
        shortDescription: 'Monolithic architecture'
      })
    ])
    const { filters, filteredExamples } = useGalleryFilters(examples)
    // Call setQuery directly (bypassing debounce in composable)
    filters.value.query = 'Microservices'
    expect(filteredExamples.value.length).toBe(1)
    expect(filteredExamples.value[0].id).toBe('ex1')
  })

  it('filters by runtime tag (OR within category)', () => {
    const examples = ref([
      makeExample({
        id: 'ex1',
        tags: [{ label: 'Spring Boot', category: 'RUNTIME' }]
      }),
      makeExample({
        id: 'ex2',
        tags: [{ label: 'Quarkus', category: 'RUNTIME' }]
      }),
      makeExample({
        id: 'ex3',
        tags: [{ label: 'Node.js', category: 'RUNTIME' }]
      })
    ])
    const { toggleFilter, filteredExamples } = useGalleryFilters(examples)
    toggleFilter('runtime', 'Spring Boot')
    expect(filteredExamples.value.length).toBe(1)
    toggleFilter('runtime', 'Quarkus')
    expect(filteredExamples.value.length).toBe(2) // OR within category
  })

  it('filters across categories with AND logic', () => {
    const examples = ref([
      makeExample({
        id: 'ex1',
        tags: [
          { label: 'Spring Boot', category: 'RUNTIME' },
          { label: 'Maven', category: 'BUILD_SYSTEM' }
        ]
      }),
      makeExample({
        id: 'ex2',
        tags: [
          { label: 'Spring Boot', category: 'RUNTIME' },
          { label: 'Gradle', category: 'BUILD_SYSTEM' }
        ]
      })
    ])
    const { toggleFilter, filteredExamples } = useGalleryFilters(examples)
    toggleFilter('runtime', 'Spring Boot')
    expect(filteredExamples.value.length).toBe(2)
    toggleFilter('buildSystem', 'Maven')
    expect(filteredExamples.value.length).toBe(1) // AND across categories
    expect(filteredExamples.value[0].id).toBe('ex1')
  })

  it('filters by integrations', () => {
    const examples = ref([
      makeExample({
        id: 'ex1',
        integrations: ['Kafka', 'REST']
      }),
      makeExample({
        id: 'ex2',
        integrations: ['REST', 'Database']
      })
    ])
    const { toggleFilter, filteredExamples } = useGalleryFilters(examples)
    toggleFilter('integrations', 'Kafka')
    expect(filteredExamples.value.length).toBe(1)
    expect(filteredExamples.value[0].id).toBe('ex1')
  })

  it('clears all filters', () => {
    const examples = ref([
      makeExample({
        id: 'ex1',
        title: 'Spring Boot',
        tags: [{ label: 'Spring Boot', category: 'RUNTIME' }]
      })
    ])
    const { toggleFilter, setQuery, clear, filteredExamples, hasActiveFilters } =
      useGalleryFilters(examples)
    setQuery('Spring')
    toggleFilter('runtime', 'Spring Boot')
    expect(filteredExamples.value.length).toBe(1)
    expect(hasActiveFilters.value).toBe(true)
    clear()
    expect(hasActiveFilters.value).toBe(false)
    expect(filteredExamples.value.length).toBe(1)
  })

  it('hasActiveFilters is true only when filters are applied', () => {
    const examples = ref([makeExample()])
    const { toggleFilter, hasActiveFilters } = useGalleryFilters(examples)
    expect(hasActiveFilters.value).toBe(false)
    toggleFilter('runtime', 'Spring Boot')
    expect(hasActiveFilters.value).toBe(true)
  })

  it('handles case-insensitive search', () => {
    const examples = ref([
      makeExample({ id: 'ex1', title: 'Spring Boot' }),
      makeExample({ id: 'ex2', title: 'QUARKUS' })
    ])
    const { setQuery, filteredExamples } = useGalleryFilters(examples)
    setQuery('spring')
    expect(filteredExamples.value.length).toBe(1)
    expect(filteredExamples.value[0].id).toBe('ex1')
  })
})

describe('useGalleryFilters kind filter and extension search', () => {
  const items = () =>
    ref([
      makeExample({ id: 'ex1', title: 'Getting Started' }),
      makeExample({
        id: 'pdf',
        kind: 'connector',
        title: 'PDF connector',
        shortDescription: 'Generate PDFs'
      }),
      makeExample({
        id: 'kafka',
        kind: 'connector',
        title: 'Kafka connector',
        integrations: ['kafka']
      }),
      makeExample({ id: 'dmn-xlsx', kind: 'plugin', title: 'DMN XLSX' })
    ])

  it('treats entries without kind as examples', () => {
    const { filteredExamples, setKind } = useGalleryFilters(items())
    setKind('example')
    expect(filteredExamples.value.map((e) => e.id)).toEqual(['ex1'])
  })

  it('filters by connector kind and combines with search', () => {
    const { filteredExamples, setKind, setQuery } = useGalleryFilters(items())
    setKind('connector')
    expect(filteredExamples.value.length).toBe(2)
    setQuery('pdf')
    expect(filteredExamples.value.map((e) => e.id)).toEqual(['pdf'])
  })

  it('searches integrations and ids across all kinds', () => {
    const { filteredExamples, setQuery } = useGalleryFilters(items())
    setQuery('kafka')
    expect(filteredExamples.value.map((e) => e.id)).toEqual(['kafka'])
    setQuery('xlsx')
    expect(filteredExamples.value.map((e) => e.id)).toEqual(['dmn-xlsx'])
  })

  it('clear resets the kind', () => {
    const { filters, setKind, clear } = useGalleryFilters(items())
    setKind('plugin')
    clear()
    expect(filters.value.kind).toBe('all')
  })
})

describe('URL round-trip', () => {
  it('filtersFromQuery reads kind, q and repeated facets; ignores unknown kinds', () => {
    const f = filtersFromQuery({
      kind: 'plugin',
      q: 'kafka',
      runtime: ['A', 'B'],
      build: 'Maven',
      integration: 'kafka',
      concept: 'DMN'
    })
    expect(f.kind).toBe('plugin')
    expect(f.query).toBe('kafka')
    expect([...f.runtime]).toEqual(['A', 'B'])
    expect([...f.buildSystem]).toEqual(['Maven'])
    expect([...f.integrations]).toEqual(['kafka'])
    expect([...f.bpmnConcepts]).toEqual(['DMN'])
    expect(filtersFromQuery({ kind: 'nope' }).kind).toBe('all')
  })

  it('filtersToQuery omits defaults and sorts facet values; round-trips', () => {
    expect(filtersToQuery(emptyFilters())).toEqual({})
    const f = emptyFilters()
    f.kind = 'connector'
    f.query = 'x'
    f.runtime = new Set(['b', 'a'])
    const q = filtersToQuery(f)
    expect(q).toEqual({ kind: 'connector', q: 'x', runtime: ['a', 'b'] })
    expect(filtersToQuery(filtersFromQuery(q))).toEqual(q)
  })

  it('applyQuery replaces the state and filterExamples can ignore kind or one facet', () => {
    const examples = ref([
      makeExample({ id: 'a', kind: 'connector', integrations: ['kafka'] }),
      makeExample({ id: 'b', kind: 'plugin', integrations: ['kafka'] }),
      makeExample({ id: 'c', kind: 'plugin', integrations: ['rest'] })
    ])
    const { filters, filteredExamples, applyQuery } = useGalleryFilters(examples)
    applyQuery({ kind: 'plugin', integration: 'kafka' })
    expect(filteredExamples.value.map((e) => e.id)).toEqual(['b'])
    expect(filterExamples(examples.value, filters.value, { kind: true }).map((e) => e.id)).toEqual([
      'a',
      'b'
    ])
    expect(
      filterExamples(examples.value, filters.value, { facet: 'integrations' }).map((e) => e.id)
    ).toEqual(['b', 'c'])
    applyQuery({})
    expect(filteredExamples.value).toHaveLength(3)
  })
})
