<script setup lang="ts">
import { computed } from 'vue'
import { isVeryDark, isVeryLight, type TechIcon } from './techLogos'

const props = withDefaults(
  defineProps<{
    icon: TechIcon
    size?: number
    /**
     * The surface the logo is drawn on. Required: the fill depends on it. A near-black logo turns
     * white only on a dark surface; a near-white logo turns ink only on a light surface.
     */
    surface: 'light' | 'dark'
    /** render in white (for dark surfaces) instead of the brand color */
    mono?: boolean
    /** decorative logos are hidden from assistive tech (use when a visible label names the tech) */
    decorative?: boolean
  }>(),
  { size: 16, mono: false, decorative: false }
)

const INK = '#0B1533'

// A logo in its brand color vanishes on a surface of nearly the same lightness: a near-black
// logo on a dark tile turns white, a near-white logo on a light surface turns ink.
const fill = computed(() => {
  if (props.mono) return '#FFFFFF'
  if (props.surface === 'dark' && isVeryDark(props.icon.hex)) return '#FFFFFF'
  if (props.surface === 'light' && isVeryLight(props.icon.hex)) return INK
  return `#${props.icon.hex}`
})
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
