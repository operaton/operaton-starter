<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{
  /** id of the input this labels; omit for a group heading (rendered as a span). */
  forId?: string
  label: string
  /** Help text; omit for no "?" toggle. */
  help?: string
  helpId: string
}>()

const open = ref(false)
</script>

<template>
  <div>
    <div class="flex items-center gap-1">
      <label v-if="props.forId" :for="props.forId" class="text-[13px] font-semibold text-ink">{{
        label
      }}</label>
      <span v-else class="text-[13px] font-semibold text-ink">{{ label }}</span>
      <button
        v-if="help"
        type="button"
        class="min-w-[40px] min-h-[40px] -my-2.5 inline-flex items-center justify-center rounded-full"
        :aria-label="`Help: ${label}`"
        :aria-expanded="open ? 'true' : 'false'"
        :aria-controls="helpId"
        @click="open = !open"
      >
        <span
          class="w-5 h-5 rounded-full bg-chip text-muted text-xs inline-flex items-center justify-center"
          aria-hidden="true"
          >?</span
        >
      </button>
    </div>
    <div
      v-if="help"
      v-show="open"
      :id="helpId"
      role="note"
      class="text-xs text-body2 bg-code p-2 rounded-lg mt-1"
    >
      {{ help }}
    </div>
  </div>
</template>
