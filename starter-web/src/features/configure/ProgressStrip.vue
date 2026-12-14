<script setup lang="ts">
defineProps<{ downloaded: boolean }>()
</script>

<template>
  <nav aria-label="Progress" class="flex-1 flex justify-center">
    <ol
      class="flex flex-wrap items-center justify-center gap-2 text-[13px] font-semibold list-none m-0 p-0"
    >
      <li class="inline-flex items-center gap-1.5 text-primary">
        <span
          class="w-[22px] h-[22px] rounded-full bg-primary text-white inline-flex items-center justify-center text-xs"
          aria-hidden="true"
          >1</span
        >
        Type<span class="sr-only"> (in progress)</span>
      </li>
      <li class="w-6 h-px bg-[#C9CFDD]" aria-hidden="true" />
      <li class="inline-flex items-center gap-1.5 text-primary">
        <span
          class="w-[22px] h-[22px] rounded-full bg-primary text-white inline-flex items-center justify-center text-xs"
          aria-hidden="true"
          >2</span
        >
        Options<span class="sr-only"> (in progress)</span>
      </li>
      <li class="w-6 h-px bg-[#C9CFDD]" aria-hidden="true" />
      <li
        class="inline-flex items-center gap-1.5"
        :class="downloaded ? 'text-primary' : 'text-body2'"
      >
        <span
          class="w-[22px] h-[22px] rounded-full inline-flex items-center justify-center text-xs"
          :class="downloaded ? 'bg-primary text-white' : 'border-[1.5px] border-[#8A93A9]'"
          aria-hidden="true"
          >{{ downloaded ? '✓' : '3' }}</span
        >
        Download<span class="sr-only">{{ downloaded ? ' (done)' : ' (not yet)' }}</span>
      </li>
    </ol>
  </nav>
</template>
