<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'
import hljs from 'highlight.js/lib/core'
import xml from 'highlight.js/lib/languages/xml'
import java from 'highlight.js/lib/languages/java'
import yaml from 'highlight.js/lib/languages/yaml'
import groovy from 'highlight.js/lib/languages/groovy'
import kotlin from 'highlight.js/lib/languages/kotlin'
import properties from 'highlight.js/lib/languages/properties'
import plaintext from 'highlight.js/lib/languages/plaintext'
import 'highlight.js/styles/github-dark.css'
import type { TreeNode } from '@/utils/fileTreeBuilder'
import type { ProjectConfig } from '@/generated/types'
import { previewTemplate } from '@/generated/api'

hljs.registerLanguage('xml', xml)
hljs.registerLanguage('java', java)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('groovy', groovy)
hljs.registerLanguage('kotlin', kotlin)
hljs.registerLanguage('properties', properties)
hljs.registerLanguage('plaintext', plaintext)

const EXT_TO_LANG: Record<string, string> = {
  java: 'java',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  gradle: 'groovy',
  kt: 'kotlin',
  kts: 'kotlin',
  properties: 'properties',
  sql: 'plaintext',
  txt: 'plaintext',
  md: 'plaintext'
}

const props = defineProps<{
  node: TreeNode | null
  config?: ProjectConfig
}>()

const copied = ref(false)
const copyError = ref(false)
const renderedContent = ref<string | null>(null)
const loading = ref(false)
const previewError = ref<string | null>(null)
const bpmnError = ref<string | null>(null)

const fileName = computed(() => props.node?.name ?? '')
const templateId = computed(() => props.node?.entry?.templateId ?? null)
const isBpmn = computed(() => fileName.value.endsWith('.bpmn'))

// BPMN viewer
const bpmnContainer = ref<HTMLElement | null>(null)
interface BpmnViewerLike {
  destroy(): void
  importXML(xml: string): Promise<unknown>
  get(name: 'canvas'): { zoom(mode: string): void }
}
let bpmnViewer: BpmnViewerLike | null = null

async function destroyBpmnViewer() {
  if (bpmnViewer) {
    bpmnViewer.destroy()
    bpmnViewer = null
  }
}

async function renderBpmn(xml: string) {
  await nextTick()
  if (!bpmnContainer.value) return
  const { default: BpmnViewer } = await import('bpmn-js/lib/Viewer')
  if (!bpmnViewer) {
    bpmnViewer = new BpmnViewer({ container: bpmnContainer.value })
  }
  try {
    bpmnError.value = null
    await bpmnViewer.importXML(xml)
    bpmnViewer.get('canvas').zoom('fit-viewport')
  } catch (err) {
    console.warn('Could not render the BPMN diagram', err)
    bpmnError.value = 'The diagram could not be rendered.'
  }
}

// When the selected file changes, show previewContent immediately (raw template source),
// then asynchronously replace it with the rendered version from the API when config is available.
watch(
  [() => props.node, () => props.config],
  async ([node]) => {
    // Set content synchronously before any await so the UI updates immediately
    if (!node || !node.entry) {
      renderedContent.value = null
      return
    }
    renderedContent.value = node.entry.previewContent ?? null
    previewError.value = null
    bpmnError.value = null

    // Destroy previous BPMN viewer (async, but happens before we render new BPMN)
    await destroyBpmnViewer()

    // Fetch rendered version (with interpolated values) if config is provided
    if (templateId.value && props.config) {
      loading.value = true
      try {
        const fetched = await previewTemplate(templateId.value, props.config)
        if (fetched !== null) {
          renderedContent.value = fetched
        }
      } catch (err) {
        console.error('Rendering the file preview failed', err)
        previewError.value =
          'Could not render this file with your values. Showing the template source.'
      } finally {
        loading.value = false
      }
    }

    if (isBpmn.value && renderedContent.value) {
      await renderBpmn(renderedContent.value)
    }
  },
  { immediate: true, deep: true }
)

onBeforeUnmount(destroyBpmnViewer)

const highlightedContent = computed(() => {
  if (isBpmn.value || !renderedContent.value) return null
  const ext = fileName.value.split('.').pop()?.toLowerCase() ?? ''
  const lang = EXT_TO_LANG[ext] ?? 'plaintext'
  return hljs.highlight(renderedContent.value, { language: lang }).value
})

async function copyContent() {
  if (!renderedContent.value) return
  try {
    await navigator.clipboard.writeText(renderedContent.value)
    copied.value = true
    copyError.value = false
    setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    copyError.value = true
    setTimeout(() => {
      copyError.value = false
    }, 2000)
  }
}
</script>

<template>
  <section v-if="node" aria-label="File content preview" class="flex flex-col min-w-0 flex-1">
    <div class="flex items-center justify-between gap-2 px-4 py-2 border-b border-[#22305A]">
      <h3 class="m-0 text-[13px] font-normal text-[#C5CCE0] font-mono truncate" :title="fileName">
        {{ fileName }}
      </h3>
      <button
        type="button"
        :disabled="!renderedContent"
        class="text-xs px-3 min-h-[40px] border rounded-lg shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
        :class="
          copyError
            ? 'border-red-300 text-red-300'
            : 'border-[#3A4A7A] text-[#C5CCE0] hover:text-white hover:border-white'
        "
        @click="copyContent"
      >
        {{ copyError ? 'Failed!' : copied ? 'Copied!' : 'Copy' }}
      </button>
    </div>

    <p v-if="previewError" role="alert" class="m-0 px-4 py-2 text-xs text-amber-200 bg-white/5">
      {{ previewError }}
    </p>
    <p v-if="bpmnError" role="alert" class="m-0 px-4 py-2 text-xs text-amber-200 bg-white/5">
      {{ bpmnError }}
    </p>

    <!-- Loading (only shown when no content available yet) -->
    <div
      v-if="loading && !renderedContent"
      class="p-4 font-mono text-xs text-[#B4BEDA] italic"
      aria-busy="true"
    >
      Loading…
    </div>

    <!-- BPMN diagram -->
    <div
      v-else-if="isBpmn"
      ref="bpmnContainer"
      class="bg-white m-3 rounded-lg overflow-hidden"
      style="height: 420px"
    />

    <!-- Syntax-highlighted source -->
    <pre
      v-else-if="highlightedContent"
      class="m-0 p-4 text-[13px] leading-[1.7] overflow-auto flex-1 max-h-[70vh] min-[1100px]:max-h-none font-mono"
    ><code class="hljs !bg-transparent !p-0" v-html="highlightedContent" /></pre>

    <!-- No preview -->
    <div v-else class="p-4 font-mono text-xs text-[#B4BEDA] italic">No preview available</div>
  </section>
</template>
