import { computed, ref, type Ref } from 'vue'
import type { Example, ExampleKind } from '@/generated/types'

export interface FilterState {
  query: string
  kind: ExampleKind | 'all'
  runtime: Set<string>
  buildSystem: Set<string>
  complexity: Set<string>
  integrations: Set<string>
  bpmnConcepts: Set<string>
}

export type FacetKey = 'runtime' | 'buildSystem' | 'complexity' | 'integrations' | 'bpmnConcepts'

export const KINDS: readonly ExampleKind[] = ['example', 'connector', 'plugin', 'client-sdk']

export function emptyFilters(): FilterState {
  return {
    query: '',
    kind: 'all',
    runtime: new Set(),
    buildSystem: new Set(),
    complexity: new Set(),
    integrations: new Set(),
    bpmnConcepts: new Set()
  }
}

/** Matching semantics: AND across facets, OR within one facet. `ignore` leaves a part out (for counts). */
export function filterExamples(
  examples: Example[],
  f: FilterState,
  ignore: { kind?: boolean; facet?: FacetKey } = {}
): Example[] {
  let result = examples
  if (!ignore.kind && f.kind !== 'all') {
    result = result.filter((ex) => (ex.kind ?? 'example') === f.kind)
  }
  if (f.query) {
    const q = f.query.toLowerCase()
    result = result.filter(
      (ex) =>
        ex.title?.toLowerCase().includes(q) ||
        ex.id?.toLowerCase().includes(q) ||
        ex.integrations?.some((i) => i.toLowerCase().includes(q)) ||
        ex.shortDescription?.toLowerCase().includes(q) ||
        ex.tags?.some((tag) => tag.label.toLowerCase().includes(q))
    )
  }
  const tagFacets: [FacetKey, string][] = [
    ['runtime', 'RUNTIME'],
    ['buildSystem', 'BUILD_SYSTEM'],
    ['complexity', 'COMPLEXITY']
  ]
  for (const [key, category] of tagFacets) {
    const set = f[key]
    if (ignore.facet === key || set.size === 0) continue
    result = result.filter((ex) =>
      ex.tags?.some((t) => t.category === category && set.has(t.label))
    )
  }
  if (ignore.facet !== 'integrations' && f.integrations.size > 0) {
    result = result.filter((ex) => ex.integrations?.some((i) => f.integrations.has(i)))
  }
  if (ignore.facet !== 'bpmnConcepts' && f.bpmnConcepts.size > 0) {
    result = result.filter((ex) => ex.bpmnConcepts?.some((c) => f.bpmnConcepts.has(c)))
  }
  return result
}

type QueryValue = string | null | (string | null)[] | undefined
const FACET_PARAMS: Record<Exclude<FacetKey, 'complexity'>, string> = {
  runtime: 'runtime',
  buildSystem: 'build',
  integrations: 'integration',
  bpmnConcepts: 'concept'
}

function values(v: QueryValue): string[] {
  const list = Array.isArray(v) ? v : [v]
  return list.filter((x): x is string => typeof x === 'string' && x !== '')
}

/** URL query -> filter state. An unknown `kind` is ignored (treated as all). */
export function filtersFromQuery(query: Record<string, QueryValue>): FilterState {
  const f = emptyFilters()
  const kind = values(query.kind)[0]
  if (kind && (KINDS as readonly string[]).includes(kind)) f.kind = kind as ExampleKind
  f.query = values(query.q)[0] ?? ''
  for (const [key, param] of Object.entries(FACET_PARAMS)) {
    values(query[param]).forEach((v) => f[key as FacetKey].add(v))
  }
  return f
}

/** Filter state -> URL query (only non-default values; facet values sorted for stable links). */
export function filtersToQuery(f: FilterState): Record<string, string | string[]> {
  const q: Record<string, string | string[]> = {}
  if (f.kind !== 'all') q.kind = f.kind
  if (f.query) q.q = f.query
  for (const [key, param] of Object.entries(FACET_PARAMS)) {
    const set = f[key as FacetKey]
    if (set.size > 0) q[param] = [...set].sort()
  }
  return q
}

export function useGalleryFilters(examples: Ref<Example[]>) {
  const filters = ref<FilterState>({
    query: '',
    kind: 'all',
    runtime: new Set(),
    buildSystem: new Set(),
    complexity: new Set(),
    integrations: new Set(),
    bpmnConcepts: new Set()
  })

  function toggleFilter(
    category: 'runtime' | 'buildSystem' | 'complexity' | 'integrations' | 'bpmnConcepts',
    value: string
  ) {
    const filterSet = filters.value[category]
    if (filterSet.has(value)) {
      filterSet.delete(value)
    } else {
      filterSet.add(value)
    }
  }

  function setKind(kind: ExampleKind | 'all') {
    filters.value.kind = kind
  }

  function setQuery(query: string) {
    filters.value.query = query
  }

  /** Replace the whole state from a URL query (the URL is the source of truth). */
  function applyQuery(query: Record<string, QueryValue>) {
    filters.value = filtersFromQuery(query)
  }

  function clear() {
    filters.value.query = ''
    filters.value.kind = 'all'
    filters.value.runtime.clear()
    filters.value.buildSystem.clear()
    filters.value.complexity.clear()
    filters.value.integrations.clear()
    filters.value.bpmnConcepts.clear()
  }

  const filteredExamples = computed(() => filterExamples(examples.value, filters.value))

  const hasActiveFilters = computed(
    () =>
      filters.value.runtime.size > 0 ||
      filters.value.buildSystem.size > 0 ||
      filters.value.complexity.size > 0 ||
      filters.value.integrations.size > 0 ||
      filters.value.bpmnConcepts.size > 0 ||
      filters.value.kind !== 'all'
  )

  return {
    filters,
    filteredExamples,
    hasActiveFilters,
    toggleFilter,
    setQuery,
    setKind,
    applyQuery,
    clear
  }
}
