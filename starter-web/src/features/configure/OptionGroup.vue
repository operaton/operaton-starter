<script setup lang="ts">
import { computed, ref } from 'vue'

export interface Option {
  value: string | number
  label: string
  hint?: string
  /** Longer description exposed as a tooltip. */
  title?: string
}

const props = withDefaults(
  defineProps<{
    label: string
    options: Option[]
    modelValue: string | number | null | undefined
    variant: 'cards' | 'segmented' | 'chips'
    /** Locked group: stays readable and focusable (aria-disabled), ignores input. */
    locked?: boolean
    describedby?: string
  }>(),
  { locked: false, describedby: undefined }
)
const emit = defineEmits<{ 'update:modelValue': [value: string | number] }>()

const buttons = ref<HTMLButtonElement[]>([])

const focusableIndex = computed(() => {
  const i = props.options.findIndex((o) => o.value === props.modelValue)
  return i === -1 ? 0 : i
})

function select(value: string | number) {
  if (props.locked) return
  emit('update:modelValue', value)
}

function onKeydown(e: KeyboardEvent, index: number) {
  const n = props.options.length
  let next: number
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % n
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + n) % n
  else return
  e.preventDefault()
  if (props.locked) return
  select(props.options[next].value)
  buttons.value[next]?.focus()
}

const groupClass = computed(() => {
  if (props.variant === 'cards')
    return 'grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-[10px]'
  if (props.variant === 'segmented') return 'flex flex-wrap gap-1 bg-track p-1 rounded-[10px]'
  return 'flex flex-wrap gap-2'
})

function itemClass(checked: boolean) {
  const lock = props.locked ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
  if (props.variant === 'cards') {
    return [
      'text-left flex flex-col gap-1 p-[14px] rounded-[10px] min-h-[76px] min-w-0 text-ink',
      checked
        ? 'bg-tint border-2 border-primary'
        : 'bg-white border border-line-strong hover:border-primary',
      lock
    ]
  }
  if (props.variant === 'segmented') {
    return [
      'flex-1 min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-semibold',
      checked
        ? 'bg-white text-ink shadow-[0_1px_3px_rgba(11,21,51,0.14)]'
        : 'bg-transparent text-body2 hover:text-ink',
      lock
    ]
  }
  return [
    'min-h-[44px] min-w-[64px] px-3 rounded-[10px] text-sm font-semibold',
    checked
      ? 'bg-tint text-primary-dark border-2 border-primary'
      : 'bg-white text-ink border border-line-strong hover:border-primary',
    lock
  ]
}
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="label"
    :aria-disabled="locked ? 'true' : undefined"
    :aria-describedby="describedby"
    :class="groupClass"
  >
    <button
      v-for="(opt, i) in options"
      :key="opt.value"
      :ref="
        (el) => {
          if (el) buttons[i] = el as HTMLButtonElement
        }
      "
      type="button"
      role="radio"
      :data-value="opt.value"
      :title="opt.title"
      :aria-checked="opt.value === modelValue ? 'true' : 'false'"
      :aria-disabled="locked ? 'true' : undefined"
      :tabindex="i === focusableIndex ? 0 : -1"
      :class="itemClass(opt.value === modelValue)"
      @click="select(opt.value)"
      @keydown="onKeydown($event, i)"
    >
      <span :class="variant === 'cards' ? 'text-sm font-bold break-words' : ''">{{
        opt.label
      }}</span>
      <span v-if="opt.hint" class="text-xs leading-snug text-body2 break-words">{{
        opt.hint
      }}</span>
    </button>
  </div>
</template>
