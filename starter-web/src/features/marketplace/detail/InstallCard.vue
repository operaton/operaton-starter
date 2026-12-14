<script setup lang="ts">
import { computed, useId } from 'vue'
import type { Coordinate, Example } from '@/generated/types'
import {
  gradleSnippet,
  installSnippet,
  mavenDependencySnippet
} from '@/features/examples/installSnippet'
import { useExampleCounters } from '@/features/examples/useExampleCounters'
import { kindOf, safeHttpUrl } from '../cardFormat'
import { BUILD_CHOICES, type BuildChoice } from './detailModel'
import { useCopy } from './useCopy'

const props = defineProps<{ entry: Example }>()
const build = defineModel<BuildChoice>('build', { required: true })

const uid = useId()
const { copied, failed, copy } = useCopy()
const { recordInstall } = useExampleCounters()

const mavenCoords = computed(() =>
  (props.entry.coordinates ?? []).filter((c) => c.type === 'maven')
)
const otherCoords = computed(() =>
  (props.entry.coordinates ?? []).filter((c) => c.type !== 'maven')
)
const isExample = computed(() => kindOf(props.entry) === 'example')
const hasCoords = computed(() => (props.entry.coordinates ?? []).length > 0)

function mavenSnippet(c: Coordinate): string {
  switch (build.value) {
    case 'maven':
      return mavenDependencySnippet(c)
    case 'gradle-groovy':
      return gradleSnippet(c, 'groovy')
    case 'gradle-kotlin':
      return gradleSnippet(c, 'kotlin')
  }
}

async function copySnippet(key: string, text: string) {
  const ok = await copy(key, text)
  if (ok && !isExample.value) await recordInstall(props.entry)
}

const repoUrl = computed(() => safeHttpUrl(props.entry.sourceRepoUrl))

const seg = (on: boolean) =>
  [
    'inline-flex items-center justify-center min-h-[40px] px-3 rounded-md text-[13px] font-semibold cursor-pointer select-none',
    'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary',
    on ? 'bg-white text-ink shadow-[0_1px_3px_rgba(11,21,51,0.12)]' : 'bg-transparent text-body2'
  ].join(' ')
</script>

<template>
  <section
    id="install"
    class="bg-white border border-line rounded-[14px] p-5 md:p-6 min-w-0"
    :aria-labelledby="`${uid}-h`"
    data-testid="install-card"
  >
    <div class="flex items-center justify-between gap-3 flex-wrap mb-4">
      <h2 :id="`${uid}-h`" class="m-0 text-lg font-bold text-ink">
        {{ hasCoords ? 'Add the dependency' : 'Get the example' }}
      </h2>
      <fieldset v-if="mavenCoords.length" class="m-0 p-0 border-0 min-w-0">
        <legend class="sr-only">Build system</legend>
        <div class="inline-flex bg-[#E9ECF4] rounded-lg p-[3px] gap-0.5 flex-wrap">
          <label v-for="b in BUILD_CHOICES" :key="b.value" class="relative">
            <input
              v-model="build"
              type="radio"
              :name="`${uid}-build`"
              :value="b.value"
              class="peer absolute inset-0 opacity-0 cursor-pointer"
              :data-testid="`build-${b.value}`"
            />
            <span :class="seg(build === b.value)">{{ b.label }}</span>
          </label>
        </div>
      </fieldset>
    </div>

    <template v-if="hasCoords">
      <div v-for="c in mavenCoords" :key="c.type + c.name" class="mb-4 last:mb-0">
        <p v-if="c.label" class="m-0 mb-1.5 text-[13px] font-semibold text-body2">{{ c.label }}</p>
        <div class="relative bg-ink rounded-xl">
          <pre
            class="m-0 p-4 pr-24 overflow-x-auto font-mono text-[13px] leading-relaxed text-[#E6EAF7]"
            tabindex="0"
            data-testid="snippet"
          ><code>{{ mavenSnippet(c) }}</code></pre>
          <button
            type="button"
            class="absolute top-2.5 right-2.5 min-h-[40px] px-3 rounded-lg border border-white/25 bg-white/10 text-white text-[13px] font-semibold cursor-pointer hover:bg-white/20"
            data-testid="copy-snippet"
            @click="copySnippet(c.name, mavenSnippet(c))"
          >
            {{ copied === c.name ? 'Copied' : 'Copy' }}
          </button>
        </div>
        <p
          v-if="failed === c.name"
          role="alert"
          class="m-0 mt-1.5 text-[13px] text-[#B42318]"
          data-testid="copy-failed"
        >
          Couldn't copy to the clipboard. Select the text above and copy it yourself.
        </p>
      </div>
      <div v-for="c in otherCoords" :key="c.type + c.name" class="mb-4 last:mb-0">
        <p v-if="c.label" class="m-0 mb-1.5 text-[13px] font-semibold text-body2">{{ c.label }}</p>
        <div class="relative bg-ink rounded-xl">
          <pre
            class="m-0 p-4 pr-24 overflow-x-auto font-mono text-[13px] leading-relaxed text-[#E6EAF7]"
            tabindex="0"
            data-testid="snippet"
          ><code>{{ installSnippet(c) }}</code></pre>
          <button
            type="button"
            class="absolute top-2.5 right-2.5 min-h-[40px] px-3 rounded-lg border border-white/25 bg-white/10 text-white text-[13px] font-semibold cursor-pointer hover:bg-white/20"
            data-testid="copy-snippet"
            @click="copySnippet(c.name, installSnippet(c))"
          >
            {{ copied === c.name ? 'Copied' : 'Copy' }}
          </button>
        </div>
        <p
          v-if="failed === c.name"
          role="alert"
          class="m-0 mt-1.5 text-[13px] text-[#B42318]"
          data-testid="copy-failed"
        >
          Couldn't copy to the clipboard. Select the text above and copy it yourself.
        </p>
      </div>
      <p role="status" class="sr-only">{{ copied ? 'Copied to the clipboard' : '' }}</p>
    </template>
    <p v-else class="m-0 text-[15px] text-body2 break-words" data-testid="get-example">
      Download the ZIP or clone from GitHub<template v-if="repoUrl"
        >:
        <a
          :href="repoUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="font-mono text-[13px] break-all"
          >{{ repoUrl }}</a
        ></template
      >.
    </p>
  </section>
</template>
