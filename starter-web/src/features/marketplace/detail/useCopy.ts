import { ref, onBeforeUnmount, type Ref } from 'vue'

/** Clipboard copy with visible success/failure state per key; never silent on failure. */
export function useCopy(): {
  copied: Ref<string | null>
  failed: Ref<string | null>
  copy: (key: string, text: string) => Promise<boolean>
} {
  const copied = ref<string | null>(null)
  const failed = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  onBeforeUnmount(() => clearTimeout(timer))

  async function copy(key: string, text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text)
    } catch (e) {
      console.warn('Could not copy to the clipboard', e)
      copied.value = null
      failed.value = key
      return false
    }
    failed.value = null
    copied.value = key
    clearTimeout(timer)
    timer = setTimeout(() => (copied.value = null), 1500)
    return true
  }
  return { copied, failed, copy }
}
