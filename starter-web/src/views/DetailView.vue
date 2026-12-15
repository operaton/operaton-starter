<script setup lang="ts">
import { computed, ref, useId, watchEffect } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { renderMarkdown } from '@/utils/markdown'
import type { Example } from '@/generated/types'
import { useMetadata } from '@/composables/useMetadata'
import ErrorBanner from '@/components/ErrorBanner.vue'
import DownloadAction from '@/features/examples/DownloadAction.vue'
import { useExampleDownload } from '@/features/examples/useExampleDownload'
import { useExampleCounters, formatCount } from '@/features/examples/useExampleCounters'
import {
  gradleSnippet,
  installSnippet,
  mavenDependencySnippet
} from '@/features/examples/installSnippet'
import TechLogo from '@/features/marketplace/TechLogo.vue'
import { logoForEntry, techStrip, tileSurface } from '@/features/marketplace/techLogos'
import {
  useProjectTray,
  trayItemFor,
  mavenCoordinates
} from '@/features/marketplace/useProjectTray'
import {
  kindOf,
  kindStyle,
  monogramFor,
  formatUpdated,
  rawFileUrl,
  repoParts,
  isEmojiIcon,
  iconImageUrl,
  safeHttpUrl
} from '@/features/marketplace/cardFormat'
import InstallCard from '@/features/marketplace/detail/InstallCard.vue'
import { useCopy } from '@/features/marketplace/detail/useCopy'
import {
  KIND_PLURAL,
  compatibilityRows,
  examplesUsing,
  findEntry,
  oftenUsedTogether,
  type BuildChoice
} from '@/features/marketplace/detail/detailModel'

const route = useRoute()
const { data: metadata, isLoading, error, reload } = useMetadata()
const uid = useId()
const likeNoteId = `like-note-${uid}`

const catalog = computed<Example[]>(() => {
  const m = metadata.value
  if (!m) return []
  if (m.examples === undefined || m.examples.length === 0) {
    // the not-found state explains the empty catalog to the user; keep a trace for debugging
    console.warn('Metadata has no catalog entries; showing the not-found state')
    return []
  }
  return m.examples
})

const entry = computed(() =>
  findEntry(
    catalog.value,
    String(route.params.owner),
    String(route.params.repo),
    String(route.params.id)
  )
)

watchEffect(() => {
  document.title = entry.value
    ? `${entry.value.title} · Operaton Starter`
    : 'Not found · Operaton Starter'
})

const kind = computed(() => (entry.value ? kindOf(entry.value) : 'example'))
const badge = computed(() => kindStyle(kind.value))
const isExample = computed(() => kind.value === 'example')

// ---- tile ----
const logo = computed(() => (entry.value ? logoForEntry(entry.value) : undefined))
const emoji = computed(() =>
  entry.value && isEmojiIcon(entry.value.icon) ? entry.value.icon : null
)
const iconFailed = ref(false)
const iconUrl = computed(() =>
  entry.value && !iconFailed.value && !logo.value ? iconImageUrl(entry.value) : null
)
function onIconError() {
  console.warn(`Icon of ${entry.value?.id} failed to load, using the monogram`)
  iconFailed.value = true
}
const monogram = computed(() => (entry.value ? monogramFor(entry.value.title) : ''))
const tileStyle = computed(() => (logo.value ? { background: `#${logo.value.hex}1F` } : undefined))

// ---- meta ----
const authors = computed(() => (entry.value?.authors ?? []).map((a) => a.name).join(', '))
const version = computed(() => entry.value?.coordinates?.find((c) => c.version)?.version)
const updated = computed(() =>
  entry.value?.lastUpdated ? formatUpdated(entry.value.lastUpdated) : undefined
)

// ---- counters ----
const { countsFor, isLiked, toggleLike, bumpDownload, recordInstall } = useExampleCounters()
const counts = computed(() => (entry.value ? countsFor(entry.value) : null))
const liked = computed(() => (entry.value ? isLiked(entry.value) : false))
const likeLabel = computed(() => {
  const title = entry.value?.title ?? ''
  const c = counts.value
  if (!c) return `Like ${title}, count unavailable`
  const noun = c.likes === 1 ? 'like' : 'likes'
  return liked.value
    ? `You liked ${title}, ${c.likes} ${noun}`
    : `Like ${title}, ${c.likes} ${noun}`
})
const downloadsLabel = computed(() => {
  const c = counts.value
  if (!c) return 'count unavailable'
  return `${c.downloads} ${c.downloads === 1 ? 'download' : 'downloads'}`
})
function onLike() {
  if (!entry.value || !counts.value) return
  void toggleLike(entry.value)
}

// ---- install / CTAs ----
const build = ref<BuildChoice>('maven')
const tray = useProjectTray()
const mavenCoords = computed(() => (entry.value ? mavenCoordinates(entry.value) : []))
const canTray = computed(
  () => !isExample.value && !!entry.value?.sourceRepo && mavenCoords.value.length > 0
)
const trayKeyOf = computed(() =>
  entry.value?.sourceRepo ? `${entry.value.sourceRepo}/${entry.value.id}` : null
)
const inTray = computed(
  () => canTray.value && trayKeyOf.value !== null && tray.has(trayKeyOf.value)
)
function toggleTray() {
  const e = entry.value
  if (!e || trayKeyOf.value === null) return
  if (tray.has(trayKeyOf.value)) tray.remove(trayKeyOf.value)
  else tray.add(trayItemFor(e))
}

const { copied, failed, copy } = useCopy()
const dependencyText = computed(() =>
  mavenCoords.value
    .map((c) =>
      build.value === 'maven'
        ? mavenDependencySnippet(c)
        : gradleSnippet(c, build.value === 'gradle-groovy' ? 'groovy' : 'kotlin')
    )
    .join('\n')
)
const otherCoord = computed(() => entry.value?.coordinates?.find((c) => c.type !== 'maven'))
async function copyHeader(key: string, text: string) {
  const ok = await copy(key, text)
  if (ok && entry.value && !isExample.value) await recordInstall(entry.value)
}

const { getStatus, download, retry } = useExampleDownload()
async function onDownload() {
  const e = entry.value
  if (!e) return
  await download(e)
  if (getStatus(e).state === 'success') bumpDownload(e)
}

// ---- overview ----
const longHtml = computed(() =>
  entry.value?.longDescription ? renderMarkdown(entry.value.longDescription) : null
)
// manifest URLs become links only when they are http(s); otherwise the text is shown without a link
const repoLink = computed(() => safeHttpUrl(entry.value?.sourceRepoUrl))
const docsLink = computed(() => safeHttpUrl(entry.value?.documentationUrl))
const screenshots = computed(() => {
  const e = entry.value
  if (!e) return []
  return (e.screenshots ?? [])
    .map((p, i) => ({ url: rawFileUrl(e, p), alt: `${e.title} screenshot ${i + 1}` }))
    .filter((s): s is { url: string; alt: string } => s.url !== null)
})

const related = computed(() => (entry.value ? examplesUsing(entry.value, catalog.value) : []))
const together = computed(() => (entry.value ? oftenUsedTogether(entry.value, catalog.value) : []))
const compat = computed(() => (entry.value ? compatibilityRows(entry.value) : []))
const issuesUrl = computed(() => {
  const parts = entry.value ? repoParts(entry.value) : null
  return parts ? `https://github.com/${parts[0]}/${parts[1]}/issues` : null
})
function detailPathOf(e: Example): string | null {
  const parts = repoParts(e)
  return parts ? `/catalog/${parts[0]}/${parts[1]}/${e.id}` : null
}
function metaOf(e: Example): string {
  return [e.runtime, e.complexity].filter((p) => !!p).join(' · ')
}

const btn =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-[10px] font-semibold text-sm cursor-pointer no-underline disabled:cursor-not-allowed disabled:opacity-70'
const btnPrimary = `${btn} border-0 bg-primary text-white hover:bg-primary-dark hover:text-white`
const btnOutline = `${btn} border border-line-strong bg-white text-ink hover:bg-code hover:text-ink`
const card = 'bg-white border border-line rounded-[14px] p-5 min-w-0'
</script>

<template>
  <div class="bg-page min-h-full">
    <!-- loading -->
    <div
      v-if="isLoading && !metadata"
      class="max-w-[1180px] mx-auto px-4 py-8"
      aria-busy="true"
      data-testid="detail-skeleton"
    >
      <span class="sr-only" role="status">Loading</span>
      <div class="animate-pulse flex flex-col gap-4">
        <div class="h-4 w-56 bg-chip rounded"></div>
        <div class="flex gap-4">
          <div class="w-[88px] h-[88px] rounded-[18px] bg-chip flex-none"></div>
          <div class="flex-1 flex flex-col gap-3">
            <div class="h-8 w-2/3 bg-chip rounded"></div>
            <div class="h-4 w-full bg-chip rounded"></div>
            <div class="h-4 w-1/2 bg-chip rounded"></div>
          </div>
        </div>
        <div class="h-48 bg-chip rounded-[14px]"></div>
      </div>
    </div>

    <!-- error -->
    <div
      v-else-if="error && !metadata"
      class="max-w-[1180px] mx-auto px-4 py-8 flex flex-col gap-3 items-start"
    >
      <ErrorBanner :error="error" />
      <button type="button" :class="btnOutline" @click="reload()">Try again</button>
    </div>

    <!-- not found -->
    <div v-else-if="!entry" class="max-w-[1180px] mx-auto px-4 py-12" data-testid="not-found">
      <h1 class="m-0 mb-2 text-3xl font-extrabold text-ink">Not found</h1>
      <p class="m-0 mb-5 text-body2">
        No catalog entry matches this address. It may have been renamed or removed.
      </p>
      <RouterLink to="/catalog" :class="btnPrimary">Back to the marketplace</RouterLink>
    </div>

    <template v-else>
      <section class="bg-white border-b border-line">
        <div class="max-w-[1180px] mx-auto px-4 md:px-6 pt-5 pb-7 flex flex-col gap-5">
          <nav aria-label="Breadcrumb" class="text-[13px] text-body2">
            <ol class="m-0 p-0 list-none flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <li><RouterLink to="/catalog" class="inline-block py-2">Marketplace</RouterLink></li>
              <li aria-hidden="true">/</li>
              <li>
                <RouterLink :to="{ path: '/catalog', query: { kind } }" class="inline-block py-2">{{
                  KIND_PLURAL[kind]
                }}</RouterLink>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" class="font-semibold text-ink break-words min-w-0">
                {{ entry.title }}
              </li>
            </ol>
          </nav>

          <div class="flex flex-wrap gap-x-6 gap-y-5 items-start">
            <span
              class="w-[88px] h-[88px] rounded-[18px] flex items-center justify-center flex-none border border-tile-line"
              :class="
                logo
                  ? ''
                  : iconUrl
                    ? 'bg-white'
                    : emoji
                      ? 'bg-[#EEF1F8]'
                      : 'bg-ink text-white text-3xl font-extrabold'
              "
              :style="tileStyle"
              data-testid="detail-tile"
            >
              <TechLogo v-if="logo" :icon="logo" :size="52" surface="light" />
              <img
                v-else-if="iconUrl"
                :src="iconUrl"
                alt=""
                class="w-[52px] h-[52px] object-contain"
                data-testid="detail-icon"
                @error="onIconError"
              />
              <span v-else-if="emoji" class="text-[44px] leading-none" aria-hidden="true">{{
                emoji
              }}</span>
              <span v-else aria-hidden="true">{{ monogram }}</span>
            </span>

            <div class="flex-1 min-w-[240px] flex flex-col gap-2.5">
              <div class="flex items-center gap-3 flex-wrap">
                <h1
                  class="m-0 text-[28px] leading-tight font-extrabold text-ink break-words min-w-0"
                >
                  {{ entry.title }}
                </h1>
                <span
                  :class="['text-xs font-bold rounded-md px-2 py-0.5', badge.classes]"
                  data-testid="kind-badge"
                  >{{ badge.label }}</span
                >
              </div>
              <p class="m-0 text-base leading-normal text-body2 break-words">
                {{ entry.shortDescription }}
              </p>
              <p
                class="m-0 flex flex-wrap gap-x-4 gap-y-1 text-sm text-body2"
                data-testid="meta-row"
              >
                <span v-if="authors"
                  >Maintained by <strong class="text-ink">{{ authors }}</strong></span
                >
                <span v-if="version"
                  >Version <strong class="text-ink">{{ version }}</strong></span
                >
                <span v-if="updated"
                  >Updated <strong class="text-ink">{{ updated }}</strong></span
                >
                <span v-if="entry.license">{{ entry.license }}</span>
              </p>
              <div class="flex items-center gap-2 flex-wrap" data-testid="counter-row">
                <button
                  type="button"
                  :class="[
                    'inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border text-[13px] font-semibold',
                    liked
                      ? 'bg-[#FDECEC] text-[#B42318] border-[#F8C9C9] hover:bg-[#FBDADA]'
                      : 'bg-white text-body2 border-line-strong hover:bg-code',
                    counts ? 'cursor-pointer' : '',
                    !counts ? 'cursor-not-allowed' : ''
                  ]"
                  :aria-pressed="liked"
                  :aria-label="likeLabel"
                  :aria-describedby="likeNoteId"
                  :disabled="!counts"
                  :title="liked ? 'Click again to take back your like' : 'Like'"
                  data-testid="like-btn"
                  @click="onLike"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    :fill="liked ? '#E5484D' : 'none'"
                    :stroke="liked ? '#E5484D' : 'currentColor'"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <path
                      d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"
                    />
                  </svg>
                  <span aria-hidden="true" data-testid="like-count">{{
                    counts ? formatCount(counts.likes) : '–'
                  }}</span>
                </button>
                <span :id="likeNoteId" class="sr-only"
                  >You can take back a like by clicking again.</span
                >
                <span
                  class="inline-flex items-center gap-1 text-[13px] font-semibold text-body2 px-1"
                  role="img"
                  :aria-label="downloadsLabel"
                  data-testid="download-count"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
                  </svg>
                  <span aria-hidden="true">{{ counts ? formatCount(counts.downloads) : '–' }}</span>
                </span>
              </div>
            </div>

            <!-- CTAs -->
            <div class="flex flex-col gap-2 w-full md:w-[220px] flex-none" data-testid="cta-column">
              <template v-if="isExample">
                <DownloadAction
                  :status="getStatus(entry)"
                  :example-id="entry.id"
                  @download="onDownload"
                  @retry="retry(entry)"
                />
                <a
                  v-if="repoLink"
                  :href="repoLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  :class="btnOutline"
                  data-testid="cta-github"
                  >View on GitHub</a
                >
              </template>
              <template v-else-if="mavenCoords.length">
                <button
                  v-if="canTray"
                  type="button"
                  :class="inTray ? `${btn} border border-primary bg-tint text-primary` : btnPrimary"
                  :aria-pressed="inTray"
                  data-testid="cta-tray"
                  @click="toggleTray"
                >
                  {{ inTray ? 'Added' : 'Add to project' }}
                </button>
                <button
                  type="button"
                  :class="canTray ? btnOutline : btnPrimary"
                  data-testid="cta-copy-dependency"
                  @click="copyHeader('header', dependencyText)"
                >
                  {{ copied === 'header' ? 'Copied' : 'Copy dependency' }}
                </button>
              </template>
              <button
                v-else-if="otherCoord"
                type="button"
                :class="btnPrimary"
                data-testid="cta-copy-install"
                @click="copyHeader('header', installSnippet(otherCoord))"
              >
                {{ copied === 'header' ? 'Copied' : 'Copy install command' }}
              </button>
              <p
                v-if="failed === 'header'"
                role="alert"
                class="m-0 text-[13px] text-[#B42318]"
                data-testid="header-copy-failed"
              >
                Couldn't copy to the clipboard. Copy it from the install section below.
              </p>
            </div>
          </div>
        </div>
      </section>

      <div class="max-w-[1180px] mx-auto px-4 md:px-6 py-7 flex flex-wrap gap-6 items-start">
        <section class="flex-[2_1_480px] min-w-0 flex flex-col gap-5">
          <InstallCard v-model:build="build" :entry="entry" />

          <section
            v-if="longHtml || screenshots.length"
            :class="card"
            aria-labelledby="overview-h"
            data-testid="overview"
          >
            <h2 id="overview-h" class="m-0 mb-3 text-lg font-bold text-ink">Overview</h2>
            <div
              v-if="longHtml"
              class="long-description text-[15px] text-body2 break-words"
              v-html="longHtml"
            />
            <div
              v-if="screenshots.length"
              class="grid gap-3 mt-4"
              style="grid-template-columns: repeat(auto-fill, minmax(220px, 1fr))"
              data-testid="screenshots"
            >
              <img
                v-for="s in screenshots"
                :key="s.url"
                :src="s.url"
                :alt="s.alt"
                loading="lazy"
                class="w-full rounded-lg border border-line"
              />
            </div>
          </section>

          <section v-if="related.length" aria-labelledby="related-h" data-testid="related">
            <h2 id="related-h" class="m-0 mb-3 text-lg font-bold text-ink">Examples that use it</h2>
            <ul
              class="m-0 p-0 list-none grid gap-3"
              style="grid-template-columns: repeat(auto-fill, minmax(240px, 1fr))"
            >
              <li v-for="r in related" :key="`${r.sourceRepo}/${r.id}`" class="min-w-0">
                <component
                  :is="detailPathOf(r) ? RouterLink : 'div'"
                  v-bind="detailPathOf(r) ? { to: detailPathOf(r) } : {}"
                  class="flex items-center gap-3 bg-white border border-line rounded-xl p-3 min-h-[56px] no-underline text-ink hover:border-primary"
                  data-testid="related-card"
                >
                  <span class="flex gap-1 flex-none">
                    <span
                      v-for="t in techStrip(r).slice(0, 2)"
                      :key="t.slug"
                      :class="[
                        'w-8 h-8 rounded-lg border flex items-center justify-center',
                        t.dark ? 'bg-tile-dark border-tile-dark' : 'bg-tile border-tile-line'
                      ]"
                      data-testid="related-tile"
                    >
                      <TechLogo :icon="t" :size="16" :surface="tileSurface(t)" />
                    </span>
                  </span>
                  <span class="min-w-0 flex flex-col">
                    <span class="text-sm font-bold break-words">{{ r.title }}</span>
                    <span v-if="metaOf(r)" class="text-xs text-body2 break-words">{{
                      metaOf(r)
                    }}</span>
                  </span>
                </component>
              </li>
            </ul>
          </section>
        </section>

        <aside class="flex-[1_1_280px] min-w-0 flex flex-col gap-5">
          <section
            v-if="compat.length"
            :class="card"
            aria-labelledby="compat-h"
            data-testid="compat"
          >
            <h2 id="compat-h" class="m-0 mb-3 text-base font-bold text-ink">Compatibility</h2>
            <dl class="m-0">
              <div
                v-for="r in compat"
                :key="r.label"
                class="flex justify-between gap-3 py-2 border-b border-divider last:border-0 text-sm"
                data-testid="compat-row"
              >
                <dt class="text-body2">{{ r.label }}</dt>
                <dd class="m-0 font-semibold text-ink text-right break-words min-w-0">
                  {{ r.value }}
                </dd>
              </div>
            </dl>
          </section>

          <section
            v-if="together.length"
            :class="card"
            aria-labelledby="together-h"
            data-testid="together"
          >
            <h2 id="together-h" class="m-0 mb-3 text-base font-bold text-ink">
              Often used together
            </h2>
            <ul class="m-0 p-0 list-none flex flex-col gap-2">
              <li
                v-for="t in together"
                :key="t.key"
                class="flex items-center gap-2.5 text-sm text-ink"
              >
                <span
                  v-if="t.icon"
                  :class="[
                    'w-8 h-8 rounded-lg border flex items-center justify-center flex-none',
                    t.icon.dark ? 'bg-tile-dark border-tile-dark' : 'bg-tile border-tile-line'
                  ]"
                >
                  <TechLogo :icon="t.icon" :size="18" :surface="tileSurface(t.icon)" decorative />
                </span>
                {{ t.label }}
              </li>
            </ul>
          </section>

          <section
            v-if="entry.sourceRepoUrl || entry.documentationUrl || issuesUrl"
            :class="card"
            aria-label="Links"
          >
            <ul class="m-0 p-0 list-none flex flex-col text-sm">
              <li v-if="entry.sourceRepoUrl">
                <a
                  v-if="repoLink"
                  :href="repoLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-block py-2.5"
                  >Source on GitHub</a
                >
                <span v-else class="inline-block py-2.5 break-all" data-testid="unsafe-link"
                  >Source: {{ entry.sourceRepoUrl }}</span
                >
              </li>
              <li v-if="entry.documentationUrl">
                <a
                  v-if="docsLink"
                  :href="docsLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-block py-2.5"
                  >Documentation</a
                >
                <span v-else class="inline-block py-2.5 break-all" data-testid="unsafe-link"
                  >Documentation: {{ entry.documentationUrl }}</span
                >
              </li>
              <li v-if="issuesUrl">
                <a
                  :href="issuesUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-block py-2.5"
                  >Report an issue</a
                >
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.long-description :deep(p) {
  margin: 0 0 0.75rem;
  line-height: 1.6;
}
.long-description :deep(ul) {
  margin: 0 0 0.75rem 1.25rem;
  padding: 0;
  list-style: disc;
}
.long-description :deep(li) {
  margin-bottom: 0.25rem;
}
.long-description :deep(a) {
  overflow-wrap: anywhere;
}
.long-description :deep(code) {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.85em;
  background: #f3f5fb;
  padding: 0.1em 0.3em;
  border-radius: 4px;
}
.long-description :deep(pre) {
  overflow-x: auto;
  background: #f3f5fb;
  padding: 0.75rem;
  border-radius: 8px;
}
.long-description :deep(img) {
  max-width: 100%;
}
</style>
