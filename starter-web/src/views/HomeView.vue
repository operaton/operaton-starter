<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import type { Example } from '@/generated/types'
import type { TechIcon } from '@/features/marketplace/techLogos'
import { useMetadata } from '@/composables/useMetadata'
import { useExampleCounters } from '@/features/examples/useExampleCounters'
import { useExampleDownload } from '@/features/examples/useExampleDownload'
import ErrorBanner from '@/components/ErrorBanner.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import CatalogCard from '@/features/marketplace/CatalogCard.vue'
import TechLogo from '@/features/marketplace/TechLogo.vue'
import { logoForEntry } from '@/features/marketplace/techLogos'
import {
  iconImageUrl,
  isEmojiIcon,
  kindOf,
  kindStyle,
  monogramFor
} from '@/features/marketplace/cardFormat'
import {
  rankEntries,
  countByKind,
  detailPathOf,
  popularPills,
  mosaicLogos,
  connectorTags
} from '@/features/marketplace/home/homeData'

type Tile =
  | { type: 'logo'; logo: TechIcon }
  | { type: 'image'; url: string }
  | { type: 'emoji'; text: string }
  | { type: 'monogram'; text: string }

const router = useRouter()
const { data: metadata, isLoading, error, reload } = useMetadata()
const { countsFor, bumpDownload } = useExampleCounters()
const { getStatus, download, retry } = useExampleDownload()

const entries = computed(() => metadata.value?.examples ?? [])
const hasCatalog = computed(() => entries.value.length > 0)
const showSections = computed(() => !isLoading.value && !error.value && metadata.value !== null)
const catalogEmpty = computed(() => showSections.value && !hasCatalog.value)

const ranked = computed(() => rankEntries(entries.value, countsFor))
const popular = computed(() => popularPills(ranked.value, 5))
const mosaic = computed(() => mosaicLogos(entries.value, 12))
const featuredConnectors = computed(() =>
  ranked.value
    .filter((e) => kindOf(e) === 'connector')
    .slice(0, 8)
    .map((entry) => ({
      entry,
      key: `${entry.sourceRepo}/${entry.id}`,
      path: detailPathOf(entry),
      tile: tileFor(entry),
      tags: connectorTags(entry, kindStyle('connector').label)
    }))
)
const topExamples = computed(() => ranked.value.filter((e) => kindOf(e) === 'example').slice(0, 3))
const templateCount = computed(() => metadata.value?.projectTypes.length ?? 0)

const categories = computed(() => [
  {
    name: 'Connectors',
    count: countByKind(entries.value, 'connector'),
    to: { path: '/catalog', query: { kind: 'connector' } },
    icon: 'M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4'
  },
  {
    name: 'Engine plugins',
    count: countByKind(entries.value, 'plugin'),
    to: { path: '/catalog', query: { kind: 'plugin' } },
    icon: 'M12 2l9 5v10l-9 5-9-5V7zM12 12l9-5M12 12v10M12 12L3 7'
  },
  {
    name: 'Client SDKs',
    count: countByKind(entries.value, 'client-sdk'),
    to: { path: '/catalog', query: { kind: 'client-sdk' } },
    icon: 'M8 6l-6 6 6 6M16 6l6 6-6 6'
  },
  {
    name: 'Examples',
    count: countByKind(entries.value, 'example'),
    to: { path: '/catalog', query: { kind: 'example' } },
    icon: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z'
  },
  {
    name: 'Project templates',
    count: templateCount.value,
    to: { path: '/configure' },
    icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7h-7z M14 14h7v7h-7z'
  }
])

// ---- search ----
const query = ref('')
const searchInput = ref<HTMLInputElement | null>(null)

function submitSearch() {
  const q = query.value.trim()
  void router.push(q ? { path: '/catalog', query: { q } } : { path: '/catalog' })
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  return (
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement ||
    t.isContentEditable ||
    t.getAttribute('contenteditable') === 'true' ||
    t.getAttribute('contenteditable') === ''
  )
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
  if (isTypingTarget(e.target)) return
  e.preventDefault()
  searchInput.value?.focus()
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))

// ---- downloads (same wiring as the gallery) ----
async function handleDownload(example: Example) {
  await download(example)
  if (getStatus(example).state === 'success') bumpDownload(example)
}

// ---- npx copy ----
const NPX = 'npx operaton-starter'
const copied = ref(false)
const copyFailed = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(copiedTimer))
async function copyNpx() {
  try {
    await navigator.clipboard.writeText(NPX)
  } catch (e) {
    console.warn('Could not copy the npx command to the clipboard', e)
    copied.value = false
    copyFailed.value = true
    return
  }
  copyFailed.value = false
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = false), 1500)
}

const failedIcons = ref<string[]>([])
function onIconError(entry: Example) {
  console.warn(`Icon of ${entry.id} failed to load, using the next fallback`)
  failedIcons.value = [...failedIcons.value, entry.id]
}

function tileFor(entry: Example): Tile {
  const logo = logoForEntry(entry)
  if (logo) return { type: 'logo' as const, logo }
  const url = failedIcons.value.includes(entry.id) ? null : iconImageUrl(entry)
  if (url) return { type: 'image' as const, url }
  if (isEmojiIcon(entry.icon)) return { type: 'emoji' as const, text: entry.icon }
  return { type: 'monogram' as const, text: monogramFor(entry.title) }
}

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
</script>

<template>
  <div class="bg-page text-ink font-sans min-w-0 overflow-x-hidden">
    <!-- hero -->
    <section class="bg-ink text-white" aria-labelledby="home-title">
      <div
        class="max-w-[1200px] mx-auto px-6 pt-8 pb-[64px] sm:pt-12 sm:pb-[72px] md:pt-16 flex flex-wrap gap-12 items-center"
      >
        <div class="flex-[1_1_560px] min-w-0 flex flex-col gap-[22px]">
          <span
            class="self-start text-[13px] font-semibold tracking-[0.04em] text-accent border border-accent/40 rounded-full px-3 py-1.5"
            >The Operaton marketplace</span
          >
          <h1
            id="home-title"
            class="m-0 text-[34px] sm:text-[42px] lg:text-[50px] leading-[1.08] font-extrabold tracking-[-0.02em] break-words"
          >
            Connect your processes to the tools you already run.
          </h1>
          <p class="m-0 text-lg leading-[1.55] text-[#C5CCE0] max-w-[560px]">
            Connectors, engine plugins, client SDKs and runnable examples, each with the dependency
            snippet for Maven and Gradle.
          </p>
          <form
            role="search"
            class="flex gap-2 max-w-[600px]"
            data-testid="home-search"
            @submit.prevent="submitSearch"
          >
            <label for="hub-search" class="sr-only">Search the marketplace</label>
            <div
              class="flex-1 min-w-0 flex items-center gap-2.5 bg-white rounded-xl px-4 min-h-[54px] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#5A6378"
                stroke-width="2"
                aria-hidden="true"
                class="flex-none"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                id="hub-search"
                ref="searchInput"
                v-model="query"
                type="search"
                autocomplete="off"
                placeholder="Search Kafka, Keycloak, Python worker…"
                class="flex-1 min-w-0 border-0 outline-none text-base text-ink bg-transparent min-h-[40px]"
              />
              <kbd
                class="hidden sm:inline font-mono text-xs text-muted border border-line-strong rounded-md px-1.5 py-0.5"
                aria-hidden="true"
                >/</kbd
              >
            </div>
            <button
              type="submit"
              :class="[
                'flex-none bg-primary text-white border-0 rounded-xl px-4 sm:px-[22px] min-h-[54px] text-base font-semibold cursor-pointer hover:bg-primary-dark focus-visible:outline-accent',
                focusRing
              ]"
            >
              Search
            </button>
          </form>
          <div v-if="popular.length" class="flex gap-2 flex-wrap items-center">
            <span class="text-[13px] text-[#B4BDD9]">Popular:</span>
            <template v-for="(p, i) in popular" :key="p.entry.sourceRepo + '/' + p.entry.id">
              <RouterLink
                v-if="p.path"
                :to="p.path"
                :class="[
                  i >= 3 ? 'hidden sm:inline-flex' : 'inline-flex',
                  'items-center gap-1.5 min-h-[40px] max-w-full text-[13px] font-medium text-[#E6EAF5] no-underline bg-white/[.08] border border-white/[.16] rounded-full pl-2 pr-3 py-1.5 hover:bg-white/[.16] focus-visible:outline-accent',
                  focusRing
                ]"
                data-testid="popular-pill"
              >
                <TechLogo :icon="p.logo" :size="14" mono decorative />
                <span class="truncate">{{ p.entry.title }}</span>
              </RouterLink>
            </template>
          </div>
        </div>
        <div
          v-if="mosaic.length"
          aria-hidden="true"
          class="hidden min-[900px]:grid flex-[0_1_420px] min-w-0 grid-cols-4 gap-3"
          data-testid="logo-mosaic"
        >
          <span
            v-for="(icon, i) in mosaic"
            :key="icon.slug"
            :class="[
              'aspect-square rounded-[14px] flex items-center justify-center border border-white/[.12]',
              i % 5 === 0 ? 'bg-primary/35' : 'bg-white/[.06]'
            ]"
          >
            <TechLogo :icon="icon" :size="34" mono decorative />
          </span>
        </div>
      </div>
    </section>

    <!-- state: error / empty -->
    <div v-if="error" class="max-w-[1200px] mx-auto px-6 pt-8">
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
    </div>
    <p
      v-else-if="catalogEmpty"
      class="max-w-[1200px] mx-auto px-6 pt-8 m-0 text-[15px] text-muted"
      data-testid="catalog-empty"
    >
      No catalog entries are configured on this server, so there is nothing to browse yet. You can
      still
      <RouterLink to="/configure" class="font-semibold text-primary">open the generator</RouterLink>
      to create a project.
    </p>

    <!-- loading -->
    <div
      v-if="isLoading"
      class="max-w-[1200px] mx-auto px-6 pt-8 pb-16 grid gap-4 grid-cols-[repeat(auto-fit,minmax(260px,1fr))]"
      aria-busy="true"
      data-testid="home-loading"
    >
      <span class="sr-only" role="status">Loading the catalog…</span>
      <SkeletonCard v-for="n in 4" :key="n" />
    </div>

    <template v-if="showSections && hasCatalog">
      <!-- categories -->
      <section class="max-w-[1200px] mx-auto px-6 -mt-9 relative" aria-label="Browse by category">
        <ul
          class="list-none m-0 p-0 grid gap-3 grid-cols-[repeat(auto-fit,minmax(200px,1fr))]"
          data-testid="categories"
        >
          <li v-for="c in categories" :key="c.name" class="min-w-0">
            <RouterLink
              :to="c.to"
              :class="[
                'flex items-center gap-3.5 bg-white border border-line rounded-xl p-[18px] min-h-[40px] no-underline text-ink shadow-[0_8px_24px_rgba(11,21,51,0.06)] hover:border-primary focus-visible:outline-primary',
                focusRing
              ]"
              data-testid="category-card"
            >
              <span
                class="w-[42px] h-[42px] flex-none rounded-[10px] bg-tint flex items-center justify-center text-primary"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path :d="c.icon" />
                </svg>
              </span>
              <span class="flex flex-col gap-0.5 min-w-0">
                <span class="text-[15px] font-bold">{{ c.name }}</span>
                <span class="text-[13px] text-muted">{{ c.count }} listed</span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </section>

      <!-- featured connectors -->
      <section
        v-if="featuredConnectors.length"
        class="max-w-[1200px] mx-auto px-6 pt-14 pb-2 flex flex-col gap-5"
        aria-labelledby="featured-title"
      >
        <div class="flex items-end justify-between gap-4 flex-wrap">
          <div class="flex flex-col gap-1.5 min-w-0">
            <h2
              id="featured-title"
              class="m-0 text-2xl sm:text-[28px] font-bold tracking-[-0.01em]"
            >
              Featured connectors
            </h2>
            <p class="m-0 text-[15px] text-muted">
              Call external systems from service tasks, message events and external task workers.
            </p>
          </div>
          <RouterLink
            :to="{ path: '/catalog', query: { kind: 'connector' } }"
            :class="[
              'inline-flex items-center min-h-[40px] text-[15px] font-semibold text-primary no-underline hover:underline',
              focusRing
            ]"
            >All connectors →</RouterLink
          >
        </div>
        <ul
          class="list-none m-0 p-0 grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))]"
          data-testid="featured-connectors"
        >
          <li v-for="c in featuredConnectors" :key="c.key" class="min-w-0 flex">
            <component
              :is="c.path ? RouterLink : 'div'"
              :to="c.path ?? undefined"
              :class="[
                'flex flex-col gap-3.5 w-full min-w-0 bg-white border border-line rounded-xl p-5 no-underline text-ink hover:border-primary focus-visible:outline-primary',
                focusRing
              ]"
              data-testid="connector-card"
            >
              <span class="flex items-center gap-3 min-w-0">
                <span
                  :class="[
                    'w-12 h-12 flex-none rounded-[10px] border flex items-center justify-center',
                    c.tile.type === 'logo' && c.tile.logo.dark
                      ? 'bg-tile-dark border-tile-dark'
                      : 'bg-tile border-tile-line'
                  ]"
                  aria-hidden="true"
                >
                  <TechLogo
                    v-if="c.tile.type === 'logo'"
                    :icon="c.tile.logo"
                    :size="28"
                    decorative
                  />
                  <img
                    v-else-if="c.tile.type === 'image'"
                    :src="c.tile.url"
                    alt=""
                    class="w-7 h-7 object-contain"
                    data-testid="connector-icon"
                    @error="onIconError(c.entry)"
                  />
                  <span v-else-if="c.tile.type === 'emoji'" class="text-[26px] leading-none">{{
                    c.tile.text
                  }}</span>
                  <span v-else class="text-base font-extrabold text-ink">{{ c.tile.text }}</span>
                </span>
                <span class="flex flex-col gap-[3px] min-w-0">
                  <span class="text-base font-bold break-words">{{ c.entry.title }}</span>
                  <span
                    :class="[
                      'self-start text-[11px] font-semibold rounded px-1.5 py-0.5',
                      kindStyle('connector').classes
                    ]"
                    >{{ kindStyle('connector').label }}</span
                  >
                </span>
              </span>
              <span class="text-sm leading-normal text-body2 line-clamp-3 break-words">{{
                c.entry.shortDescription
              }}</span>
              <span class="mt-auto flex gap-1.5 flex-wrap">
                <span
                  v-for="t in c.tags"
                  :key="t"
                  class="text-xs font-medium text-tag bg-chip rounded-full px-[9px] py-[3px] break-words"
                  >{{ t }}</span
                >
              </span>
            </component>
          </li>
        </ul>
      </section>

      <!-- examples -->
      <section
        v-if="topExamples.length"
        class="max-w-[1200px] mx-auto px-6 pt-12 pb-2 flex flex-col gap-5"
        aria-labelledby="examples-title"
      >
        <div class="flex items-end justify-between gap-4 flex-wrap">
          <div class="flex flex-col gap-1.5 min-w-0">
            <h2
              id="examples-title"
              class="m-0 text-2xl sm:text-[28px] font-bold tracking-[-0.01em]"
            >
              Examples that run as downloaded
            </h2>
            <p class="m-0 text-[15px] text-muted">
              Each one builds green, has tests, and shows which technologies it wires together.
            </p>
          </div>
          <RouterLink
            :to="{ path: '/catalog', query: { kind: 'example' } }"
            :class="[
              'inline-flex items-center min-h-[40px] text-[15px] font-semibold text-primary no-underline hover:underline',
              focusRing
            ]"
            >All examples →</RouterLink
          >
        </div>
        <div
          class="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))]"
          data-testid="top-examples"
        >
          <CatalogCard
            v-for="ex in topExamples"
            :key="ex.sourceRepo + '/' + ex.id"
            :example="ex"
            :download-status="getStatus(ex)"
            @download="handleDownload(ex)"
            @retry="retry(ex)"
          />
        </div>
      </section>

      <!-- from scratch -->
      <section class="max-w-[1200px] mx-auto px-6 pt-12 pb-16" aria-labelledby="scratch-title">
        <div
          class="flex items-center gap-6 flex-wrap bg-white border border-line rounded-xl px-6 py-5"
        >
          <span
            class="w-[42px] h-[42px] flex-none rounded-[10px] bg-chip flex items-center justify-center text-ink"
            aria-hidden="true"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <div class="flex-[1_1_300px] min-w-0 flex flex-col gap-1">
            <h2 id="scratch-title" class="m-0 text-base font-bold">Starting from scratch?</h2>
            <p class="m-0 text-sm text-muted">
              Generate a blank process application, process archive or DMN project, and add
              marketplace extensions while you configure it.
            </p>
          </div>
          <div class="flex items-center gap-2 flex-wrap min-w-0">
            <code
              class="font-mono text-[13px] text-tag bg-code border border-line rounded-lg px-3 py-2.5"
              >{{ NPX }}</code
            >
            <button
              type="button"
              :class="[
                'inline-flex items-center min-h-[40px] px-3.5 rounded-lg border border-line-strong bg-white text-ink text-sm font-semibold cursor-pointer hover:bg-code focus-visible:outline-primary',
                focusRing
              ]"
              data-testid="copy-npx"
              @click="copyNpx"
            >
              {{ copied ? 'Copied' : 'Copy' }}
              <span class="sr-only"> the npx command</span>
            </button>
          </div>
          <RouterLink
            to="/configure"
            :class="[
              'inline-flex items-center min-h-[40px] px-4 rounded-lg border border-primary text-primary font-semibold text-sm no-underline hover:bg-tint focus-visible:outline-primary',
              focusRing
            ]"
            >Open the generator</RouterLink
          >
          <p v-if="copied" role="status" class="sr-only">Command copied</p>
          <p
            v-if="copyFailed"
            role="alert"
            class="basis-full m-0 text-[13px] text-[#B91C1C]"
            data-testid="copy-failed"
          >
            Couldn't copy to the clipboard. Select the command and copy it yourself.
          </p>
        </div>
      </section>
    </template>
  </div>
</template>
