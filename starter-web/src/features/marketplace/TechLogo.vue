<script setup lang="ts">
import { computed } from 'vue'
import { isVeryDark, type TechIcon } from './techLogos'

const props = withDefaults(
  defineProps<{
    icon: TechIcon
    size?: number
    /** render in white (for dark surfaces) instead of the brand color */
    mono?: boolean
    /** decorative logos are hidden from assistive tech (use when a visible label names the tech) */
    decorative?: boolean
  }>(),
  { size: 16, mono: false, decorative: false }
)

// a near-black logo on a dark tile would vanish: switch it to white
const fill = computed(() =>
  props.mono || (props.icon.dark && isVeryDark(props.icon.hex)) ? '#FFFFFF' : `#${props.icon.hex}`
)
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    :fill="fill"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : icon.title"
    :aria-hidden="decorative ? 'true' : undefined"
    focusable="false"
  >
    <path :d="icon.path" />
  </svg>
</template>
