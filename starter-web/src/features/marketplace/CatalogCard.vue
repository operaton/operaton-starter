<script setup lang="ts">
import { ref, computed, useId, onBeforeUnmount } from 'vue'
import { RouterLink } from 'vue-router'
import type { Example } from '@/generated/types'
import { installSnippet } from '@/features/examples/installSnippet'
import type { DownloadStatus } from '@/features/examples/useExampleDownload'
import { useExampleCounters, formatCount } from '@/features/examples/useExampleCounters'
import TechLogo from './TechLogo.vue'
import { logoForEntry, techStrip } from './techLogos'
import { useProjectTray, trayItemFor, mavenCoordinates } from './useProjectTray'
import {
  kindOf,
  kindStyle,
  monogramFor,
  initialsOf,
  formatUpdated,
  rawFileUrl,
  repoParts,
  isEmojiIcon,
  iconImageUrl
} from './cardFormat'

const props = withDefaults(
  defineProps<{
    example: Example
    downloadStatus?: DownloadStatus
    /** show the author and "updated …" line (the gallery toggles it; hidden by default) */
    showDetails?: boolean
  }>(),
  { downloadStatus: () => ({ state: 'idle' }), showDetails: false }
)
const emit = defineEmits<{
  download: []
  retry: []
}>()

// unique per card instance: two repositories can use the same example id
const uid = useId()
const likeNoteId = `like-note-${uid}`
const titleId = `card-title-${uid}`

const kind = computed(() => kindOf(props.example))
const badge = computed(() => kindStyle(kind.value))

// ---- preview ladder: screenshot > logo > emoji > monogram ----
const screenshotFailed = ref(false)
const screenshotUrl = computed(() => {
  const path = props.example.screenshots?.[0]
  return path ? rawFileUrl(props.example, path) : null
})
const logo = computed(() => logoForEntry(props.example))
const iconFailed = ref(false)
const iconUrl = computed(() => (iconFailed.value ? null : iconImageUrl(props.example)))
const emoji = computed(() => (isEmojiIcon(props.example.icon) ? props.example.icon : null))
const monogram = computed(() => monogramFor(props.example.title))
const preview = computed<'screenshot' | 'logo' | 'icon' | 'emoji' | 'monogram'>(() => {
  if (screenshotUrl.value && !screenshotFailed.value) return 'screenshot'
  if (logo.value) return 'logo'
  if (iconUrl.value) return 'icon'
  if (emoji.value) return 'emoji'
  return 'monogram'
})
const previewStyle = computed(() =>
  preview.value === 'logo' && logo.value ? { background: `#${logo.value.hex}1F` } : undefined
)
const previewBg = computed(() =>
  preview.value === 'screenshot' ? 'bg-[#F7F8FC]' : preview.value === 'logo' ? '' : 'bg-[#EEF1F8]'
)
function onIconError() {
  console.warn(`Icon of ${props.example.id} failed to load, using the next preview`)
  iconFailed.value = true
}
function onScreenshotError() {
  console.warn(`Screenshot of ${props.example.id} failed to load, using the next preview`)
  screenshotFailed.value = true
}

/** Client SDKs show the shell install command in the logo preview. */
const previewCommand = computed(() => {
  const c = props.example.coordinates?.find((x) => x.type !== 'maven')
  return c ? installSnippet(c) : null
})

// ---- body ----
const detailPath = computed(() => {
  const parts = repoParts(props.example)
  return parts ? `/catalog/${parts[0]}/${parts[1]}/${props.example.id}` : null
})
const strip = computed(() => techStrip(props.example))
const concepts = computed(() => (props.example.bpmnConcepts ?? []).slice(0, 2))
const authorName = computed(() => props.example.authors?.[0]?.name ?? null)
const updated = computed(() =>
  props.example.lastUpdated ? `updated ${formatUpdated(props.example.lastUpdated)}` : null
)
const authorLine = computed(() =>
  [authorName.value, updated.value].filter((p) => p !== null).join(' · ')
)
const authorInitials = computed(() => (authorName.value ? initialsOf(authorName.value) : null))

// ---- counters (likes are one-way; counts show – when unavailable) ----
const { countsFor, isLiked, like, recordInstall } = useExampleCounters()
const counts = computed(() => countsFor(props.example))
const liked = computed(() => isLiked(props.example))
const likeLabel = computed(() => {
  const c = counts.value
  const n = c ? c.likes : 0
  const noun = n === 1 ? 'like' : 'likes'
  if (!c) return `Like ${props.example.title}, count unavailable`
  return liked.value
    ? `You liked ${props.example.title}, ${n} ${noun}`
    : `Like ${props.example.title}, ${n} ${noun}`
})
const likeTitle = "Likes are counted once and can't be taken back"
const downloadsLabel = computed(() => {
  const c = counts.value
  if (!c) return 'count unavailable'
  return `${c.downloads} ${c.downloads === 1 ? 'download' : 'downloads'}`
})
function onLike() {
  if (liked.value || !counts.value) return
  void like(props.example)
}

// ---- CTA ----
const isExample = computed(() => kind.value === 'example')
const tray = useProjectTray()
const canTray = computed(
  () => !isExample.value && !!props.example.sourceRepo && mavenCoordinates(props.example).length > 0
)
const inTray = computed(
  () => canTray.value && tray.has(`${props.example.sourceRepo}/${props.example.id}`)
)
function toggleTray() {
  const key = `${props.example.sourceRepo}/${props.example.id}`
  if (tray.has(key)) tray.remove(key)
  else tray.add(trayItemFor(props.example))
}

const firstCoordinate = computed(() => props.example.coordinates?.[0])
const copied = ref(false)
const copyFailed = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(copiedTimer))

async function copyInstall() {
  const c = firstCoordinate.value
  if (!c) throw new Error(`Entry ${props.example.id} has no coordinate to install`)
  try {
    await navigator.clipboard.writeText(installSnippet(c))
  } catch (e) {
    // clipboard unavailable or denied: tell the user instead of pretending it worked
    console.warn('Could not copy the install snippet to the clipboard', e)
    copied.value = false
    copyFailed.value = true
    return
  }
  copyFailed.value = false
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = false), 1500)
  await recordInstall(props.example)
}

const downloading = computed(() => props.downloadStatus.state === 'downloading')
const downloadFailed = computed(() => props.downloadStatus.state === 'error')
const downloadedOk = computed(() => props.downloadStatus.state === 'success')

const ctaClasses =
  'inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-[10px] font-semibold text-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-70'
const primaryCta = `${ctaClasses} border-0 bg-primary text-white hover:bg-primary-dark`
const toggleCta = `${ctaClasses} border border-primary bg-white text-primary hover:bg-tint aria-pressed:bg-tint`
</script>

<template>
  <article
    :aria-labelledby="titleId"
    class="bg-white border border-line rounded-[14px] overflow-hidden flex flex-col min-w-0"
    data-testid="catalog-card"
  >
    <!-- preview -->
    <div
      :class="[
        'relative h-[148px] border-b border-tile-line flex items-center justify-center overflow-hidden',
        previewBg
      ]"
      :style="previewStyle"
      :data-preview="preview"
      data-testid="card-preview"
    >
      <img
        v-if="preview === 'screenshot' && screenshotUrl"
        :src="screenshotUrl"
        :alt="`Screenshot of ${example.title}`"
        loading="lazy"
        class="w-full h-full object-contain bg-white p-2"
        @error="onScreenshotError"
      />
      <div
        v-else-if="preview === 'logo' && logo"
        class="flex flex-col items-center gap-2.5 px-3 max-w-full"
      >
        <span
          class="w-[76px] h-[76px] rounded-[18px] bg-white shadow-[0_4px_14px_rgba(11,21,51,0.10)] flex items-center justify-center"
        >
          <TechLogo :icon="logo" :size="44" />
        </span>
        <code
          v-if="previewCommand"
          class="font-mono text-[11px] text-tag bg-white/85 rounded-md px-2 py-1 max-w-full overflow-hidden text-ellipsis whitespace-nowrap"
          data-testid="preview-command"
          >{{ previewCommand }}</code
        >
      </div>
      <span
        v-else-if="preview === 'icon' && iconUrl"
        class="w-[76px] h-[76px] rounded-[18px] bg-white shadow-[0_4px_14px_rgba(11,21,51,0.10)] flex items-center justify-center"
      >
        <img
          :src="iconUrl"
          alt=""
          loading="lazy"
          class="w-[44px] h-[44px] object-contain"
          data-testid="preview-icon"
          @error="onIconError"
        />
      </span>
      <span
        v-else-if="preview === 'emoji'"
        class="w-[76px] h-[76px] rounded-[18px] bg-white shadow-[0_4px_14px_rgba(11,21,51,0.10)] flex items-center justify-center text-[40px] leading-none"
        aria-hidden="true"
        data-testid="preview-emoji"
        >{{ emoji }}</span
      >
      <span
        v-else
        class="w-[76px] h-[76px] rounded-[18px] bg-ink text-white flex items-center justify-center text-2xl font-extrabold tracking-tight"
        aria-hidden="true"
        data-testid="preview-monogram"
        >{{ monogram }}</span
      >
      <span
        :class="[
          'absolute right-2.5 top-2.5 text-[11px] font-bold rounded-[5px] px-[7px] py-0.5',
          badge.classes
        ]"
        data-testid="kind-badge"
        >{{ badge.label }}</span
      >
    </div>

    <div class="px-[18px] pt-4 pb-[18px] flex flex-col gap-2.5 flex-1 min-w-0">
      <h3 :id="titleId" class="m-0 text-[17px] font-bold break-words">
        <RouterLink
          v-if="detailPath"
          :to="detailPath"
          class="text-ink hover:text-primary no-underline hover:underline"
          data-testid="card-title-link"
          >{{ example.title }}</RouterLink
        >
        <template v-else>{{ example.title }}</template>
      </h3>
      <p class="m-0 text-sm leading-normal text-body2 line-clamp-3 break-words">
        {{ example.shortDescription }}
      </p>

      <div v-if="strip.length || concepts.length" class="flex items-center gap-1.5 flex-wrap">
        <span
          v-for="t in strip"
          :key="t.slug"
          :title="t.title"
          :class="[
            'w-[26px] h-[26px] rounded-md border flex items-center justify-center',
            t.dark ? 'bg-tile-dark border-tile-dark' : 'bg-tile border-tile-line'
          ]"
          data-testid="tech-tile"
        >
          <TechLogo :icon="t" :size="15" />
        </span>
        <span
          v-for="c in concepts"
          :key="c"
          class="text-xs font-medium text-tag bg-chip rounded-full px-[9px] py-[3px] break-words"
          data-testid="concept-chip"
          >{{ c }}</span
        >
      </div>

      <div
        v-if="showDetails && authorLine"
        class="flex items-center gap-2 text-xs text-body2"
        data-testid="author-line"
      >
        <span
          v-if="authorInitials"
          class="w-[22px] h-[22px] rounded-full bg-[#DCE3F5] text-ink flex items-center justify-center text-[10px] font-bold flex-none"
          aria-hidden="true"
          >{{ authorInitials }}</span
        >
        <span class="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{{
          authorLine
        }}</span>
      </div>

      <!-- footer: likes, downloads, call to action -->
      <div class="mt-auto pt-2.5 border-t border-divider flex flex-col gap-2">
        <div class="flex items-center gap-2 flex-wrap" data-testid="counter-row">
          <button
            type="button"
            :class="[
              'like-btn inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg border text-[13px] font-semibold',
              liked
                ? 'bg-[#FDECEC] text-[#B42318] border-[#F8C9C9] cursor-default'
                : 'bg-white text-body2 border-line-strong',
              !liked && counts ? 'cursor-pointer hover:bg-code' : '',
              !counts ? 'cursor-not-allowed' : ''
            ]"
            :aria-pressed="liked"
            :aria-label="likeLabel"
            :aria-describedby="likeNoteId"
            :aria-disabled="liked ? 'true' : undefined"
            :title="likeTitle"
            :disabled="!counts"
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
            >Likes are counted once and can't be taken back.</span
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

          <span class="flex-1" aria-hidden="true"></span>

          <!-- CTA: download (examples), add to project (maven extensions), install (others) -->
          <slot name="cta">
            <template v-if="isExample">
              <button
                v-if="downloadFailed"
                type="button"
                :class="primaryCta"
                data-testid="cta-retry"
                @click="emit('retry')"
              >
                Retry
              </button>
              <button
                v-else
                type="button"
                :class="primaryCta"
                :disabled="downloading"
                :aria-busy="downloading"
                data-testid="cta-download"
                @click="emit('download')"
              >
                {{ downloading ? 'Downloading…' : 'Download' }}
              </button>
            </template>
            <button
              v-else-if="canTray"
              type="button"
              :class="toggleCta"
              :aria-pressed="inTray"
              data-testid="cta-tray"
              @click="toggleTray"
            >
              {{ inTray ? 'Added' : 'Add to project' }}
            </button>
            <button
              v-else-if="firstCoordinate"
              type="button"
              :class="primaryCta"
              data-testid="cta-install"
              @click="copyInstall"
            >
              {{ copied ? 'Copied' : 'Install' }}
            </button>
            <RouterLink
              v-else-if="detailPath"
              :to="detailPath"
              :class="[toggleCta, 'no-underline']"
              data-testid="cta-details"
              >View details</RouterLink
            >
          </slot>
        </div>

        <p v-if="downloadedOk" role="status" class="m-0 text-[13px] font-medium text-[#166534]">
          Downloaded {{ example.id }}.zip ✓
        </p>
        <p
          v-if="isExample && downloadFailed"
          role="alert"
          class="m-0 text-[13px] text-[#B91C1C]"
          data-testid="download-error"
        >
          {{ downloadStatus.error ?? 'Download failed' }}
        </p>
        <p v-if="copied" role="status" class="sr-only">Install snippet copied</p>
        <p v-if="copyFailed" role="status" class="m-0 text-xs text-ink" data-testid="copy-failed">
          Couldn't copy to the clipboard. Open the details page and copy the snippet yourself.
        </p>
      </div>
    </div>
  </article>
</template>
