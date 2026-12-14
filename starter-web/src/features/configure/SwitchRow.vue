<script setup lang="ts">
const props = defineProps<{
  id: string
  label: string
  hint: string
  modelValue: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

function toggle() {
  emit('update:modelValue', !props.modelValue)
}
</script>

<template>
  <div class="flex items-center gap-4 py-3.5 border-t border-divider first:border-t-0">
    <div class="flex-1 min-w-0 flex flex-col gap-0.5">
      <span class="text-sm font-semibold text-ink">{{ label }}</span>
      <span :id="`${id}-hint`" class="text-[13px] text-body2 break-words">{{ hint }}</span>
    </div>
    <button
      :id="id"
      type="button"
      role="switch"
      :aria-checked="modelValue ? 'true' : 'false'"
      :aria-label="label"
      :aria-describedby="`${id}-hint`"
      class="relative w-12 h-7 shrink-0 rounded-full border-0 p-0 cursor-pointer transition-colors before:absolute before:-inset-2 before:content-['']"
      :class="modelValue ? 'bg-primary' : 'bg-[#8A93A9]'"
      @click="toggle"
    >
      <span
        class="absolute top-[3px] w-[22px] h-[22px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-all"
        :class="modelValue ? 'left-[23px]' : 'left-[3px]'"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
