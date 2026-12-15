<script setup lang="ts">
import { ref, computed, onBeforeUnmount } from 'vue'
import type { ProjectConfig } from '@/generated/types'
import {
  buildCliCommand,
  buildSystemLabel,
  cliNotices,
  CliUnsupportedError
} from '@/features/configure/cli'
import { configureSearch } from '@/composables/useProjectForm'
import type { TrayDependency } from '@/features/marketplace/useProjectTray'

const props = defineProps<{
  config: ProjectConfig
  isValid: boolean
  /** id of the <form> the Download ZIP button submits (the bar sits outside the form). */
  formId: string
  typeLabel: string
  isGenerating?: boolean
  /** project-tray keys (`owner/repo/id`) the shared link carries as `extensions` */
  extensionKeys?: string[]
  /** the project tray resolved for this project; the CLI notices name the ones not sent */
  extensions?: TrayDependency[]
}>()

type Feedback = { kind: 'ok' | 'error'; text: string }
const feedback = ref<Feedback | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined

function show(f: Feedback) {
  feedback.value = f
  if (timer) clearTimeout(timer)
  timer = setTimeout(
    () => {
      feedback.value = null
    },
    f.kind === 'error' ? 6000 : 2500
  )
}
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
})

const summary = computed(
  () =>
    `${props.typeLabel} · ${buildSystemLabel(props.config.buildSystem)} · Java ${props.config.javaVersion}`
)

const shareableUrl = computed(
  () =>
    `${window.location.origin}/configure?${configureSearch(props.config, props.extensionKeys ?? [])}`
)

async function writeClipboard(text: string): Promise<void> {
  if (!navigator.clipboard) {
    throw new Error('Clipboard is not available in this browser context (needs HTTPS).')
  }
  await navigator.clipboard.writeText(text)
}

async function copyLink() {
  try {
    await writeClipboard(shareableUrl.value)
    show({ kind: 'ok', text: 'Link copied' })
  } catch (err) {
    console.error('Copying the share link failed', err)
    show({
      kind: 'error',
      text: `Could not copy the link: ${err instanceof Error ? err.message : String(err)}`
    })
  }
}

async function copyCli() {
  try {
    const command = buildCliCommand(props.config)
    const notices = cliNotices(props.config, props.extensions ?? [])
    await writeClipboard(command)
    show({
      kind: 'ok',
      text: notices.length ? `CLI command copied. ${notices.join(' ')}` : 'CLI command copied'
    })
  } catch (err) {
    if (!(err instanceof CliUnsupportedError)) console.error('Copying the CLI command failed', err)
    show({ kind: 'error', text: err instanceof Error ? err.message : String(err) })
  }
}

const btn =
  'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-[10px] border border-line-strong bg-white text-ink font-semibold text-sm hover:border-primary hover:text-primary transition-colors'
</script>

<template>
  <div class="bg-white border-t border-line shadow-[0_-6px_20px_rgba(11,21,51,0.06)]">
    <div class="max-w-[1280px] mx-auto px-6 py-3.5 flex flex-wrap items-center gap-3">
      <div class="flex-[1_1_280px] min-w-0 text-sm text-body2">
        <strong class="text-ink break-words">{{ summary }}</strong>
        <p v-if="!isValid" id="action-invalid" class="m-0 text-xs text-red-700">
          Fix the highlighted fields to enable the download.
        </p>
        <p
          role="status"
          aria-live="polite"
          class="m-0 text-xs break-words"
          :class="feedback?.kind === 'error' ? 'text-red-700' : 'text-green-700'"
        >
          {{ feedback ? feedback.text : '' }}
        </p>
      </div>
      <button type="button" :class="btn" @click="copyLink">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
          <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
        </svg>
        Share link
      </button>
      <button type="button" :class="btn" @click="copyCli">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M4 17l6-6-6-6M12 19h8" />
        </svg>
        Copy CLI command
      </button>
      <button
        type="submit"
        :form="formId"
        :disabled="isGenerating || !isValid"
        :aria-busy="isGenerating ? 'true' : 'false'"
        :aria-describedby="isValid ? undefined : 'action-invalid'"
        class="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-[10px] bg-primary text-white font-bold text-[15px] hover:bg-primary-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
        </svg>
        {{ isGenerating ? 'Generating…' : 'Download ZIP' }}
      </button>
    </div>
  </div>
</template>
