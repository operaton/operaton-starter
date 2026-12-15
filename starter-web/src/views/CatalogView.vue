<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Example, ExampleKind } from '@/generated/types'
import { useMetadata } from '@/composables/useMetadata'
import { useExamples } from '@/features/examples/useExamples'
import {
  emptyFilters,
  filtersFromQuery,
  filtersToQuery,
  filterExamples,
  type FacetKey,
  type FilterState
} from '@/features/examples/useGalleryFilters'
import { useExampleDownload } from '@/features/examples/useExampleDownload'
import { useExampleCounters } from '@/features/examples/useExampleCounters'
import {
  SORT_OPTIONS,
  readStoredSort,
  sortExamples,
  storeSort,
  type SortKey
} from '@/features/examples/gallerySort'
import ErrorBanner from '@/components/ErrorBanner.vue'
import ExamplesEmptyState from '@/features/examples/ExamplesEmptyState.vue'
import CatalogCard from '@/features/marketplace/CatalogCard.vue'
import TechLogo from '@/features/marketplace/TechLogo.vue'
import { logoForKey } from '@/features/marketplace/techLogos'
import ProjectTray from '@/features/marketplace/catalog/ProjectTray.vue'

const route = useRoute()
const router = useRouter()
const { data: metadata, isLoading, error, reload } = useMetadata()
const { examples, runtimes, buildSystems, bpmnConcepts } = useExamples()
const { getStatus, download, retry } = useExampleDownload()
const { error: countersError, countsFor, bumpDownload } = useExampleCounters()

// ---- URL is the state ----
const filters = computed<FilterState>(() => filtersFromQuery(route.query))
const SORT_SHORT: Record<SortKey, string> = {
  downloads: 'Downloads',
  likes: 'Likes',
  updated: 'Updated'
}
const SORT_KEYS = SORT_OPTIONS.map((o) => o.key)
const storedSort = ref<SortKey | null>(readStoredSort())
function urlSort(): SortKey | null {
  const raw = route.query.sort
  return SORT_KEYS.find((k) => k === raw) ?? null
}
// the URL wins, then the stored choice; the default never reorders when counts arrive
const effectiveSort = computed<SortKey>(() => {
  void route.query.sort
  return urlSort() ?? storedSort.value ?? 'updated'
})

// author and last update on the cards: off by default, `details=1` in the URL turns them on
const showDetails = computed(() => route.query.details === '1')

function navigate(
  next: FilterState,
  sort: SortKey | null = urlSort(),
  details: boolean = showDetails.value
) {
  const query: Record<string, string | string[]> = filtersToQuery(next)
  if (sort) query.sort = sort
  if (details) query.details = '1'
  void router.replace({ query }).catch((e: unknown) => {
    console.error('Could not update the catalog URL', e)
  })
}
function cloneFilters(f: FilterState): FilterState {
  return {
    ...f,
    runtime: new Set(f.runtime),
    buildSystem: new Set(f.buildSystem),
    complexity: new Set(f.complexity),
    integrations: new Set(f.integrations),
    bpmnConcepts: new Set(f.bpmnConcepts)
  }
}
function pickKind(kind: ExampleKind | 'all') {
  const next = cloneFilters(filters.value)
  next.kind = kind
  // The runtime facet is hidden for client SDKs: drop a stale selection so it cannot filter invisibly.
  if (kind === 'client-sdk') next.runtime.clear()
  navigate(next)
}
function toggleFacet(facet: FacetKey, value: string) {
  const next = cloneFilters(filters.value)
  if (next[facet].has(value)) next[facet].delete(value)
  else next[facet].add(value)
  navigate(next)
}
function clearQuery() {
  const next = cloneFilters(filters.value)
  next.query = ''
  navigate(next)
}
function clearAll() {
  navigate(emptyFilters())
}
function setSort(key: SortKey) {
  storedSort.value = key
  storeSort(key)
  navigate(filters.value, key)
}
function toggleDetails() {
  navigate(filters.value, urlSort(), !showDetails.value)
}

// ---- categories ----
interface Category {
  kind: ExampleKind | 'all'
  nav: string
  title: string
  lead: string
}
const CATEGORIES: Category[] = [
  {
    kind: 'all',
    nav: 'All',
    title: 'Marketplace',
    lead: 'Connectors, plugins, client SDKs and runnable examples for Operaton.'
  },
  {
    kind: 'connector',
    nav: 'Connectors',
    title: 'Connectors',
    lead: 'Call external systems from service tasks, message events and workers.'
  },
  {
    kind: 'plugin',
    nav: 'Engine plugins',
    title: 'Engine plugins',
    lead: 'Extend the engine: identity, metrics, tracing and testing.'
  },
  {
    kind: 'client-sdk',
    nav: 'Client SDKs',
    title: 'Client SDKs',
    lead: 'Write external task workers in the language your team uses.'
  },
  {
    kind: 'example',
    nav: 'Examples',
    title: 'Examples',
    lead: 'Runnable projects with tests and a walkthrough README.'
  }
]
const category = computed(
  () => CATEGORIES.find((c) => c.kind === filters.value.kind) ?? CATEGORIES[0]!
)
// counts follow the search and facets, but not the category itself
const categoryBase = computed(() => filterExamples(examples.value, filters.value, { kind: true }))
function categoryCount(kind: ExampleKind | 'all'): number {
  return kind === 'all'
    ? categoryBase.value.length
    : categoryBase.value.filter((e) => (e.kind ?? 'example') === kind).length
}

// ---- facets ----
interface Facet {
  key: FacetKey
  param: string
  legend: string
  options: string[]
}
const integrations = computed(() =>
  [...new Set(examples.value.flatMap((e) => e.integrations ?? []))].sort()
)
const FACETS_DEF: { key: FacetKey; param: string; legend: string }[] = [
  { key: 'runtime', param: 'runtime', legend: 'Runtime' },
  { key: 'buildSystem', param: 'build', legend: 'Build system' },
  { key: 'integrations', param: 'integration', legend: 'Integration' },
  { key: 'bpmnConcepts', param: 'concept', legend: 'BPMN concept' }
]
const facetOptions = computed<Facet[]>(() =>
  // Client SDKs have exactly one entry per runtime, so a runtime filter adds nothing there.
  FACETS_DEF.filter((f) => !(f.key === 'runtime' && filters.value.kind === 'client-sdk'))
    .map((f) => ({
      ...f,
      options:
        f.key === 'runtime'
          ? runtimes.value
          : f.key === 'buildSystem'
            ? buildSystems.value
            : f.key === 'integrations'
              ? integrations.value
              : bpmnConcepts.value
    }))
    .filter((f) => f.options.length > 0)
)
function facetCount(facet: FacetKey, value: string): number {
  const probe = cloneFilters(filters.value)
  probe[facet] = new Set([value])
  return filterExamples(examples.value, probe).length
}
function facetCounts(facet: FacetKey, options: string[]): Record<string, number> {
  return Object.fromEntries(options.map((o) => [o, facetCount(facet, o)]))
}
const counts = computed(() => {
  // recompute whenever filters or data change
  void filters.value
  void examples.value
  return Object.fromEntries(
    facetOptions.value.map((f) => [f.key, facetCounts(f.key, f.options)])
  ) as Record<FacetKey, Record<string, number>>
})

// Options with no result in the current selection are hidden (a selected one stays, so it can be
// unticked); a facet with nothing left to offer is hidden entirely.
const visibleFacets = computed(() =>
  facetOptions.value
    .map((f) => ({
      ...f,
      visible: f.options.filter((o) => counts.value[f.key][o] > 0 || filters.value[f.key].has(o))
    }))
    .filter((f) => f.visible.length > 0)
)

// ---- results ----
const results = computed(() => filterExamples(examples.value, filters.value))
const sorted = computed(() => sortExamples(results.value, effectiveSort.value, countsFor))
const chips = computed(() => {
  const out: { label: string; remove: () => void; id: string }[] = []
  if (filters.value.query) {
    out.push({
      id: 'q',
      label: `Search: ${filters.value.query}`,
      remove: clearQuery
    })
  }
  for (const f of FACETS_DEF) {
    for (const v of [...filters.value[f.key]].sort()) {
      out.push({ id: `${f.key}:${v}`, label: v, remove: () => toggleFacet(f.key, v) })
    }
  }
  return out
})
const narrowed = computed(() => chips.value.length > 0 || filters.value.kind !== 'all')
const resultLabel = computed(() => {
  const n = results.value.length
  return `${n} ${n === 1 ? 'result' : 'results'}`
})
const entryKey = (e: Example) => `${e.sourceRepo ?? ''}/${e.id}`

async function handleDownload(example: Example) {
  await download(example)
  // The server counts the ZIP download; the UI only bumps its local display after success.
  if (getStatus(example).state === 'success') bumpDownload(example)
}

const railOpen = ref(false)
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
const legendCls = 'text-xs font-bold tracking-[0.06em] uppercase text-muted p-0 pb-2.5'
</script>

<template>
  <div class="bg-page min-h-full text-ink">
    <div
      class="max-w-[1320px] mx-auto px-4 md:px-6 pt-7 pb-16 grid gap-6 grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_280px]"
    >
      <button
        type="button"
        :class="[
          'md:hidden min-h-[44px] px-4 rounded-[10px] border border-line-strong bg-white font-semibold text-sm text-left flex items-center justify-between cursor-pointer',
          focus
        ]"
        :aria-expanded="railOpen"
        aria-controls="catalog-rail"
        data-testid="filters-toggle"
        @click="railOpen = !railOpen"
      >
        <span>Filters</span>
        <span aria-hidden="true">{{ railOpen ? '−' : '+' }}</span>
      </button>

      <aside
        id="catalog-rail"
        aria-label="Categories and filters"
        :class="[
          'flex-col gap-7 min-w-0 md:row-span-2 xl:row-span-1 md:self-start',
          railOpen ? 'flex' : 'hidden md:flex'
        ]"
      >
        <nav aria-label="Categories" class="flex flex-col gap-0.5">
          <span class="text-xs font-bold tracking-[0.06em] uppercase text-muted px-3 pb-2"
            >Browse</span
          >
          <button
            v-for="c in CATEGORIES"
            :key="c.kind"
            type="button"
            :aria-current="filters.kind === c.kind ? 'page' : undefined"
            :data-testid="`cat-${c.kind}`"
            :class="[
              'flex justify-between items-center w-full min-h-[40px] px-3 py-2 border-0 rounded-lg cursor-pointer text-sm text-left',
              filters.kind === c.kind
                ? 'bg-tint text-kind-example-fg font-semibold'
                : 'bg-transparent text-ink font-medium hover:bg-chip',
              focus
            ]"
            @click="pickKind(c.kind)"
          >
            <span>{{ c.nav }}</span>
            <span class="text-xs text-muted" data-testid="cat-count">{{
              categoryCount(c.kind)
            }}</span>
          </button>
        </nav>

        <fieldset
          v-for="f in visibleFacets"
          :key="f.key"
          class="border-0 m-0 px-3 flex flex-col gap-1 min-w-0"
          :data-testid="`facet-${f.param}`"
        >
          <legend :class="legendCls">{{ f.legend }}</legend>
          <label
            v-for="o in f.visible"
            :key="o"
            class="flex items-center gap-2.5 text-sm min-h-[40px] cursor-pointer"
          >
            <input
              type="checkbox"
              class="w-[18px] h-[18px] flex-none accent-primary"
              :checked="filters[f.key].has(o)"
              :value="o"
              @change="toggleFacet(f.key, o)"
            />
            <TechLogo
              v-if="f.key === 'integrations' && logoForKey(o)"
              :icon="logoForKey(o)!"
              :size="16"
              surface="light"
              decorative
            />
            <span class="flex-1 min-w-0 break-words">{{ o }}</span>
            <span class="text-xs text-muted" data-testid="facet-count">{{ counts[f.key][o] }}</span>
          </label>
        </fieldset>
      </aside>

      <section class="min-w-0 flex flex-col gap-4" :aria-busy="isLoading" data-testid="results">
        <div class="flex flex-col gap-1.5">
          <h1 class="m-0 text-[28px] font-bold tracking-[-0.01em]" data-testid="catalog-title">
            {{ category.title }}
          </h1>
          <p class="m-0 text-[15px] text-muted" data-testid="catalog-lead">{{ category.lead }}</p>
        </div>

        <ErrorBanner :error="error">
          <template #actions>
            <button
              type="button"
              class="mt-3 inline-flex items-center min-h-[44px] px-4 rounded-[10px] border border-line-strong bg-white text-ink font-semibold text-sm hover:bg-code"
              data-testid="metadata-retry"
              @click="reload()"
            >
              Try again
            </button>
          </template>
        </ErrorBanner>
        <ErrorBanner :error="countersError" />

        <div class="flex items-center justify-between gap-3 flex-wrap">
          <div class="flex flex-col gap-2 min-w-0">
            <p class="m-0 text-sm font-semibold" role="status" data-testid="result-count">
              {{ resultLabel }}
            </p>
            <ul
              v-if="chips.length"
              class="list-none m-0 p-0 flex gap-1.5 flex-wrap"
              data-testid="chips"
            >
              <li
                v-for="c in chips"
                :key="c.id"
                class="inline-flex items-center gap-1 text-[13px] font-medium bg-tint text-kind-example-fg rounded-full pl-3 pr-1 py-0.5 max-w-full"
              >
                <span class="break-words min-w-0">{{ c.label }}</span>
                <button
                  type="button"
                  :aria-label="`Remove filter ${c.label}`"
                  :class="[
                    'w-10 h-10 border-0 bg-transparent text-kind-example-fg cursor-pointer rounded-full text-base',
                    focus
                  ]"
                  @click="c.remove"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            </ul>
          </div>
          <div class="flex items-center gap-2 flex-wrap max-w-full">
            <button
              type="button"
              :aria-pressed="showDetails"
              :class="[
                'inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-[10px] border text-[13px] font-semibold cursor-pointer',
                showDetails
                  ? 'bg-tint border-primary text-kind-example-fg'
                  : 'bg-white border-line-strong text-body2 hover:bg-chip',
                focus
              ]"
              data-testid="details-toggle"
              @click="toggleDetails"
            >
              <span
                aria-hidden="true"
                :class="[
                  'w-4 h-4 flex-none rounded border flex items-center justify-center text-[11px] leading-none',
                  showDetails
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-line-strong'
                ]"
                >{{ showDetails ? '✓' : '' }}</span
              >
              Show author and last update
            </button>
            <div
              class="inline-flex flex-nowrap gap-1 p-1 bg-track rounded-[10px] max-w-full"
              role="group"
              aria-label="Sort entries"
              data-testid="sort-control"
            >
              <button
                v-for="opt in SORT_OPTIONS"
                :key="opt.key"
                type="button"
                :aria-pressed="effectiveSort === opt.key"
                :aria-label="opt.label"
                :data-testid="`sort-${opt.key}`"
                :class="[
                  'min-h-[40px] px-2 sm:px-3 rounded-lg border-0 text-[13px] font-semibold cursor-pointer whitespace-nowrap',
                  effectiveSort === opt.key
                    ? 'bg-white text-ink shadow-[0_1px_3px_rgba(11,21,51,0.12)]'
                    : 'bg-transparent text-body2',
                  focus
                ]"
                @click="setSort(opt.key)"
              >
                <span class="sm:hidden" aria-hidden="true">{{ SORT_SHORT[opt.key] }}</span>
                <span class="hidden sm:inline" aria-hidden="true">{{ opt.label }}</span>
              </button>
            </div>
          </div>
        </div>

        <div
          v-if="isLoading"
          class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]"
          data-testid="catalog-loading"
        >
          <div v-for="n in 6" :key="n" class="h-72 rounded-[14px] bg-track animate-pulse"></div>
        </div>
        <ExamplesEmptyState
          v-else-if="sorted.length === 0 && !error"
          :has-active-filters="narrowed"
          @clear-filters="clearAll"
        />
        <div
          v-else
          class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]"
          data-testid="catalog-grid"
        >
          <CatalogCard
            v-for="e in sorted"
            :key="entryKey(e)"
            :example="e"
            :download-status="getStatus(e)"
            :show-details="showDetails"
            @download="handleDownload(e)"
            @retry="retry(e)"
          />
        </div>
      </section>

      <ProjectTray
        :catalog="metadata?.examples ?? null"
        class="md:col-start-2 xl:col-start-3 xl:row-start-1"
      />
    </div>
  </div>
</template>
