<script setup lang="ts">
import { ref, computed } from 'vue'
import { RouterLink } from 'vue-router'
import TechLogo from '../TechLogo.vue'
import type { TechIcon } from '../techLogos'
import type { Example } from '@/generated/types'
import {
  useProjectTray,
  resolveTrayItems,
  trayKey,
  trayTile,
  type TrayBuildSystem
} from '../useProjectTray'

const props = defineProps<{
  /** current catalog; null while it is loading or failed to load */
  catalog: Example[] | null
}>()

const tray = useProjectTray()
const { items, count } = tray

const BUILD_OPTIONS: { key: TrayBuildSystem; label: string }[] = [
  { key: 'maven', label: 'Maven' },
  { key: 'gradle-groovy', label: 'Gradle Groovy' },
  { key: 'gradle-kotlin', label: 'Gradle Kotlin' }
]
const build = ref<TrayBuildSystem>('maven')
// the generator opens with the build system chosen here
const GENERATOR_BUILD: Record<TrayBuildSystem, 'MAVEN' | 'GRADLE_GROOVY' | 'GRADLE_KOTLIN'> = {
  maven: 'MAVEN',
  'gradle-groovy': 'GRADLE_GROOVY',
  'gradle-kotlin': 'GRADLE_KOTLIN'
}
const generatorTarget = computed(() => ({
  path: '/configure',
  query: { buildSystem: GENERATOR_BUILD[build.value] }
}))
const resolved = computed(() => resolveTrayItems(items.value, props.catalog))
// the tile shows the same picture as the entry's card: its technology logo, else its emoji icon
const entriesByKey = computed(() => {
  const map = new Map<string, Example>()
  for (const e of props.catalog ?? []) {
    if (e.sourceRepo) map.set(trayKey(e), e)
  }
  return map
})
function tileFor(key: string): { logo?: TechIcon; emoji?: string } {
  return trayTile(entriesByKey.value.get(key))
}
const snippets = computed(() => tray.snippetsFor(build.value, props.catalog))
const hasSnippets = computed(() => snippets.value.length > 0)
const STATUS_NOTE: Record<string, string> = {
  missing: 'no longer in the catalog',
  'no-maven': 'no longer has a Maven dependency',
  unresolved: 'catalog not available, so no snippet'
}

const copied = ref(false)
const copyFailed = ref(false)

async function copySnippets() {
  try {
    await navigator.clipboard.writeText(snippets.value)
  } catch (e) {
    // never silent: show the snippets so they can be selected by hand
    console.warn('Could not copy the dependency snippets to the clipboard', e)
    copied.value = false
    copyFailed.value = true
    return
  }
  copyFailed.value = false
  copied.value = true
}

function pickBuild(key: TrayBuildSystem) {
  build.value = key
  copied.value = false
}

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
</script>

<template>
  <aside
    aria-label="Your project"
    class="bg-white border border-line rounded-xl p-5 flex flex-col gap-3.5 shadow-[0_8px_24px_rgba(11,21,51,0.06)] self-start xl:sticky xl:top-4 min-w-0"
    data-testid="project-tray"
  >
    <div class="flex items-center justify-between">
      <h2 class="m-0 text-base font-bold">Your project</h2>
      <span
        class="text-xs font-semibold text-kind-example-fg bg-tint rounded-full px-[9px] py-[3px]"
        data-testid="tray-count"
        >{{ count }} added</span
      >
    </div>

    <ul v-if="items.length" class="list-none m-0 p-0 flex flex-col gap-2" data-testid="tray-list">
      <li
        v-for="item in resolved"
        :key="item.key"
        class="flex items-center gap-2.5 text-sm min-w-0"
      >
        <span
          class="w-7 h-7 flex-none rounded-[7px] bg-tile border border-tile-line flex items-center justify-center text-sm"
          aria-hidden="true"
        >
          <TechLogo
            v-if="tileFor(item.key).logo"
            :icon="tileFor(item.key).logo!"
            :size="16"
            surface="light"
            decorative
          />
          <span v-else-if="tileFor(item.key).emoji">{{ tileFor(item.key).emoji }}</span>
          <span v-else class="text-[10px] font-bold text-ink">{{
            item.title.slice(0, 2).toUpperCase()
          }}</span>
        </span>
        <span class="flex-1 min-w-0 break-words"
          >{{ item.title }}
          <span
            v-if="item.status !== 'ok'"
            class="block text-xs text-muted"
            data-testid="tray-stale"
            >{{ STATUS_NOTE[item.status] }}</span
          ></span
        >
        <button
          type="button"
          :aria-label="`Remove ${item.title}`"
          :class="[
            'w-10 h-10 flex-none border-0 bg-transparent text-muted text-lg cursor-pointer rounded-lg hover:text-ink',
            focus
          ]"
          @click="tray.remove(item.key)"
        >
          <span aria-hidden="true">×</span>
        </button>
      </li>
    </ul>
    <p v-else class="m-0 text-[13px] text-muted" data-testid="tray-empty">
      Nothing added yet. Use “Add to project” on a connector or plugin to collect its dependency
      here.
    </p>

    <p v-if="items.length" class="m-0 text-[13px] text-muted" data-testid="tray-hint">
      Copy the dependencies into your build file, or open the generator to start a new project with
      them.
    </p>

    <div
      role="group"
      aria-label="Build system for the snippets"
      class="flex flex-wrap gap-1 p-1 bg-track rounded-[10px]"
    >
      <button
        v-for="o in BUILD_OPTIONS"
        :key="o.key"
        type="button"
        :aria-pressed="build === o.key"
        :data-testid="`tray-build-${o.key}`"
        :class="[
          'flex-1 min-h-[40px] px-2 rounded-lg border-0 text-[13px] font-semibold cursor-pointer',
          build === o.key
            ? 'bg-white text-ink shadow-[0_1px_3px_rgba(11,21,51,0.12)]'
            : 'bg-transparent text-body2',
          focus
        ]"
        @click="pickBuild(o.key)"
      >
        {{ o.label }}
      </button>
    </div>

    <button
      type="button"
      :disabled="!hasSnippets"
      :class="[
        'min-h-[44px] rounded-[10px] border border-line-strong bg-white text-ink font-semibold text-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
        focus
      ]"
      data-testid="tray-copy"
      @click="copySnippets"
    >
      {{ copied ? 'Copied' : 'Copy snippets' }}
    </button>
    <p v-if="copied" role="status" class="sr-only">Dependency snippets copied</p>
    <div v-if="copyFailed" role="status" data-testid="copy-failed" class="flex flex-col gap-2">
      <p class="m-0 text-[13px] text-ink">
        Couldn't copy to the clipboard. Select the snippets below and copy them yourself.
      </p>
      <pre
        tabindex="0"
        class="m-0 p-3 rounded-lg bg-ink text-white text-xs font-mono overflow-x-auto select-all"
        data-testid="copy-fallback"
        >{{ snippets }}</pre>
    </div>

    <RouterLink
      :to="generatorTarget"
      :class="[
        'flex items-center justify-center min-h-[44px] bg-primary text-white no-underline font-semibold text-[15px] rounded-[10px] hover:bg-primary-dark',
        focus
      ]"
      data-testid="tray-generator"
      >Open the generator</RouterLink
    >
  </aside>
</template>
