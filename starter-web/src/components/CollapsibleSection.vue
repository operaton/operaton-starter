<script setup lang="ts">
import { ref } from 'vue'

defineProps<{
  id: string
  title: string
  description?: string
  count?: number
}>()

const open = ref(true)
</script>

<template>
  <section :id="id" class="py-8 px-6 md:px-8 max-w-content mx-auto border-b border-neutral-200 scroll-mt-32">
    <h2 class="mb-2">
      <button
        type="button"
        class="flex items-center gap-2 text-left text-2xl font-semibold text-neutral-900"
        :aria-expanded="open"
        :aria-controls="`${id}-content`"
        :data-testid="`toggle-${id}`"
        @click="open = !open"
      >
        <span aria-hidden="true" class="inline-block text-base text-neutral-500 transition-transform" :class="open ? 'rotate-90' : ''">▶</span>
        {{ title }}
        <span v-if="count !== undefined" class="text-base font-normal text-neutral-500">({{ count }})</span>
      </button>
    </h2>
    <p v-if="description" class="text-sm text-neutral-500 mb-6">{{ description }}</p>
    <div v-show="open" :id="`${id}-content`">
      <slot />
    </div>
  </section>
</template>
