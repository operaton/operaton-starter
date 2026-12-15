<script setup lang="ts">
import { ref, computed, nextTick, useId } from 'vue'
import { RouterLink } from 'vue-router'
import type { Example, ProblemDetail } from '@/generated/types'
import TechLogo from '@/features/marketplace/TechLogo.vue'
import { kindOf } from '@/features/marketplace/cardFormat'
import {
  dependencyFor,
  mavenCoordinates,
  trayKey,
  trayTile,
  type GeneratorProjectType,
  type TrayDependency
} from '@/features/marketplace/useProjectTray'

const props = defineProps<{
  /** the tray resolved for the current project type */
  extensions: TrayDependency[]
  /** current catalog; null while it is loading or failed to load */
  catalog: Example[] | null
  loading: boolean
  error: ProblemDetail | null
  projectType: GeneratorProjectType
  /** validation message for the extensions, if any */
  invalid?: string
}>()
const emit = defineEmits<{
  add: [entry: Example]
  remove: [key: string]
  retry: []
}>()

const uid = useId()
const inputId = `extension-search-${uid}`
const listboxId = `extension-options-${uid}`
const errorId = `extensions-error-${uid}`
const optionId = (i: number) => `extension-option-${uid}-${i}`

const NOTES: Record<Exclude<TrayDependency['status'], 'ok'>, string> = {
  'no-version': 'no version in the catalog — add it to your build by hand',
  'starter-only':
    'only a Spring Boot starter, which a process archive cannot use — not added to the project',
  'invalid-coordinate':
    'the catalog coordinate is not groupId:artifactId — add it to your build by hand',
  'no-maven': 'no longer has a Maven dependency — not added to the project',
  missing: 'no longer in the catalog — not added to the project',
  unresolved: 'catalog not loaded yet'
}
function noteFor(e: TrayDependency): string | null {
  return e.status === 'ok' ? null : NOTES[e.status]
}

const entriesByKey = computed(() => {
  const map = new Map<string, Example>()
  for (const e of props.catalog ?? []) {
    if (e.sourceRepo) map.set(trayKey(e), e)
  }
  return map
})
function tileFor(key: string) {
  return trayTile(entriesByKey.value.get(key))
}

// ---- add: a searchable combobox over connectors and plugins that are not added yet ----
const added = computed(() => new Set(props.extensions.map((e) => e.key)))
const candidates = computed<Example[]>(() =>
  (props.catalog ?? [])
    .filter((e) => {
      const kind = kindOf(e)
      return (
        (kind === 'connector' || kind === 'plugin') &&
        !!e.sourceRepo &&
        mavenCoordinates(e).length > 0 &&
        !added.value.has(trayKey(e))
      )
    })
    .sort((a, b) => a.title.localeCompare(b.title))
)
const query = ref('')
const open = ref(false)
const active = ref(-1)
const matches = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return candidates.value
  return candidates.value.filter((e) =>
    [e.title, e.id, e.shortDescription, ...(e.integrations ?? [])]
      .filter((s): s is string => typeof s === 'string')
      .some((s) => s.toLowerCase().includes(q))
  )
})
function artifactFor(entry: Example): string | null {
  const choice = dependencyFor(entry, props.projectType)
  return 'artifactId' in choice ? choice.artifactId : null
}

// the listbox is only shown (and announced as expanded) while it has options
const listOpen = computed(() => open.value && matches.value.length > 0)

const input = ref<HTMLInputElement | null>(null)
const statusMsg = ref('')

function openList() {
  open.value = true
}
function close() {
  open.value = false
  active.value = -1
}
function move(delta: number) {
  if (!open.value) {
    openList()
    active.value = delta > 0 ? 0 : matches.value.length - 1
    return
  }
  const n = matches.value.length
  if (n === 0) return
  active.value = active.value < 0 ? (delta > 0 ? 0 : n - 1) : (active.value + delta + n) % n
  void nextTick(() =>
    document.getElementById(optionId(active.value))?.scrollIntoView?.({ block: 'nearest' })
  )
}
function choose(entry: Example) {
  emit('add', entry)
  statusMsg.value = `${entry.title} added`
  query.value = ''
  close()
  input.value?.focus()
}
function onEnter(e: KeyboardEvent) {
  // never submit the configure form (that would download the ZIP) from the search field
  e.preventDefault()
  const entry = open.value ? matches.value[active.value] : undefined
  if (entry) choose(entry)
}
function onEscape() {
  if (open.value) close()
  else query.value = ''
}
function onInput() {
  openList()
  active.value = -1
}
const root = ref<HTMLElement | null>(null)
function remove(e: TrayDependency) {
  const index = props.extensions.findIndex((x) => x.key === e.key)
  emit('remove', e.key)
  statusMsg.value = `${e.title} removed`
  // the clicked button is gone: keep focus in the section (next item, else previous, else the
  // search field, else the empty-state link)
  void nextTick(() => {
    const buttons = root.value?.querySelectorAll<HTMLElement>(
      '[data-testid="extension-item"] button'
    )
    const target =
      buttons?.[index] ??
      buttons?.[index - 1] ??
      input.value ??
      root.value?.querySelector<HTMLElement>('[data-testid="extensions-empty"] a')
    target?.focus()
  })
}

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
</script>

<template>
  <section
    ref="root"
    class="bg-white border border-line rounded-[14px] p-6 flex flex-col gap-4"
    aria-labelledby="extensions-title"
    data-testid="extensions-section"
  >
    <div class="flex flex-col gap-1">
      <h2 id="extensions-title" class="m-0 text-base font-bold">Extensions</h2>
      <p class="m-0 text-[13px] text-body2">
        Connectors and plugins from the marketplace, added to the generated build. Your project tray
        in the marketplace shows the same list.
      </p>
    </div>

    <ul
      v-if="extensions.length"
      class="list-none m-0 p-0 flex flex-col gap-2"
      data-testid="extensions-list"
    >
      <li
        v-for="e in extensions"
        :key="e.key"
        class="flex items-center gap-2.5 text-sm min-w-0"
        data-testid="extension-item"
      >
        <span
          class="w-7 h-7 flex-none rounded-[7px] bg-tile border border-tile-line flex items-center justify-center text-sm"
          aria-hidden="true"
        >
          <TechLogo
            v-if="tileFor(e.key).logo"
            :icon="tileFor(e.key).logo!"
            :size="16"
            surface="light"
            decorative
          />
          <span v-else-if="tileFor(e.key).emoji">{{ tileFor(e.key).emoji }}</span>
          <span v-else class="text-[10px] font-bold text-ink">{{
            e.title.slice(0, 2).toUpperCase()
          }}</span>
        </span>
        <span class="flex-1 min-w-0 break-words">
          <span class="font-medium">{{ e.title }}</span>
          <code
            v-if="e.artifactId"
            class="block font-mono text-xs text-muted break-all"
            data-testid="extension-artifact"
            >{{ e.artifactId }}</code
          >
          <span
            v-if="noteFor(e)"
            class="block text-xs text-[#8A4B00]"
            data-testid="extension-note"
            >{{ noteFor(e) }}</span
          >
        </span>
        <button
          type="button"
          :aria-label="`Remove ${e.title}`"
          :class="[
            'w-10 h-10 flex-none border-0 bg-transparent text-muted text-lg cursor-pointer rounded-lg hover:text-ink hover:bg-chip',
            focus
          ]"
          @click="remove(e)"
        >
          <span aria-hidden="true">×</span>
        </button>
      </li>
    </ul>
    <p v-else class="m-0 text-[13px] text-body2" data-testid="extensions-empty">
      No extensions added. Add a connector or plugin below, or
      <RouterLink to="/catalog" :class="['font-semibold text-primary underline', focus]"
        >browse the marketplace</RouterLink
      >.
    </p>

    <p
      v-if="invalid"
      :id="errorId"
      role="alert"
      class="m-0 text-xs text-red-600"
      data-testid="extensions-error"
    >
      {{ invalid }}
    </p>

    <div
      v-if="catalog === null && loading"
      aria-busy="true"
      class="flex flex-col gap-2"
      data-testid="extensions-loading"
    >
      <span class="sr-only" role="status">Loading the marketplace catalog…</span>
      <div class="h-11 rounded-lg bg-chip animate-pulse" aria-hidden="true"></div>
    </div>
    <!-- the page-level ErrorBanner shows the error's details; here only its effect and a retry -->
    <div
      v-else-if="catalog === null && error"
      role="alert"
      class="flex flex-wrap items-center gap-3"
      data-testid="extensions-catalog-error"
    >
      <p class="m-0 text-sm text-red-700">
        The marketplace catalog could not be loaded, so extensions can't be added.
      </p>
      <button
        type="button"
        :class="[
          'inline-flex items-center min-h-[44px] px-4 rounded-[10px] border border-line-strong bg-white text-ink font-semibold text-sm hover:bg-code',
          focus
        ]"
        data-testid="extensions-retry"
        @click="emit('retry')"
      >
        Try again
      </button>
    </div>
    <p v-else-if="catalog === null" class="m-0 text-[13px] text-body2">
      The marketplace catalog is not available.
    </p>
    <p
      v-else-if="candidates.length === 0"
      class="m-0 text-[13px] text-body2"
      data-testid="extensions-none-left"
    >
      {{
        extensions.length
          ? 'Every connector and plugin with a Maven dependency is already added.'
          : 'The marketplace has no connectors or plugins with a Maven dependency yet.'
      }}
      <RouterLink to="/catalog" :class="['font-semibold text-primary underline', focus]"
        >Open the marketplace</RouterLink
      >
    </p>
    <div v-else class="relative flex flex-col gap-1.5">
      <label :for="inputId" class="text-[13px] font-semibold text-ink">Add extension</label>
      <input
        :id="inputId"
        ref="input"
        v-model="query"
        type="text"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        placeholder="Search connectors and plugins"
        aria-autocomplete="list"
        :aria-expanded="listOpen ? 'true' : 'false'"
        :aria-controls="listboxId"
        :aria-activedescendant="listOpen && active >= 0 ? optionId(active) : undefined"
        :aria-describedby="invalid ? errorId : undefined"
        class="w-full min-h-[44px] px-3 py-2.5 text-sm border border-line-strong rounded-lg text-ink"
        data-testid="extension-search"
        @input="onInput"
        @focus="openList"
        @click="openList"
        @blur="close"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter="onEnter"
        @keydown.esc.prevent="onEscape"
      />
      <ul
        v-show="listOpen"
        :id="listboxId"
        role="listbox"
        aria-label="Connectors and plugins"
        class="list-none m-0 p-1 absolute left-0 right-0 top-full mt-1 z-20 max-h-72 overflow-y-auto bg-white border border-line-strong rounded-lg shadow-[0_8px_24px_rgba(11,21,51,0.12)]"
        data-testid="extension-options"
      >
        <li
          v-for="(entry, i) in matches"
          :id="optionId(i)"
          :key="trayKey(entry)"
          role="option"
          :aria-selected="i === active ? 'true' : 'false'"
          :class="[
            'flex items-center gap-2.5 min-h-[44px] px-2.5 py-1.5 rounded-md cursor-pointer text-sm min-w-0',
            i === active ? 'bg-tint outline outline-2 outline-primary' : 'hover:bg-chip'
          ]"
          data-testid="extension-option"
          @mousedown.prevent
          @click="choose(entry)"
        >
          <span
            class="w-7 h-7 flex-none rounded-[7px] bg-tile border border-tile-line flex items-center justify-center text-sm"
            aria-hidden="true"
          >
            <TechLogo
              v-if="tileFor(trayKey(entry)).logo"
              :icon="tileFor(trayKey(entry)).logo!"
              :size="16"
              surface="light"
              decorative
            />
            <span v-else-if="tileFor(trayKey(entry)).emoji">{{
              tileFor(trayKey(entry)).emoji
            }}</span>
            <span v-else class="text-[10px] font-bold text-ink">{{
              entry.title.slice(0, 2).toUpperCase()
            }}</span>
          </span>
          <span class="flex-1 min-w-0 break-words">
            {{ entry.title }}
            <span v-if="artifactFor(entry)" class="block font-mono text-xs text-muted break-all">{{
              artifactFor(entry)
            }}</span>
          </span>
        </li>
      </ul>
      <p
        v-if="open && matches.length === 0"
        role="status"
        class="m-0 absolute left-0 right-0 top-full mt-1 z-20 px-3 py-2.5 bg-white border border-line-strong rounded-lg text-[13px] text-body2 break-words shadow-[0_8px_24px_rgba(11,21,51,0.12)]"
        data-testid="extension-no-match"
      >
        No connector or plugin matches “{{ query.trim() }}”.
      </p>
    </div>
    <p role="status" class="sr-only" data-testid="extensions-status">{{ statusMsg }}</p>
  </section>
</template>
