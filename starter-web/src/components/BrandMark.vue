<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 32 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <rect width="32" height="32" rx="8" fill="#184AEF" />
    <circle cx="11" cy="16" r="4" fill="none" stroke="#FFFFFF" stroke-width="2" />
    <path d="M15 16h5" stroke="#FFFFFF" stroke-width="2" />
    <rect
      x="20"
      y="12"
      width="6"
      height="8"
      rx="1.5"
      fill="none"
      stroke="#27F3E0"
      stroke-width="2"
    />
  </svg>
</template>
