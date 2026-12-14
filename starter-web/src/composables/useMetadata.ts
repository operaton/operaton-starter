import { ref, type Ref } from 'vue'
import { getMetadata } from '@/generated/api'
import type { Metadata, ProblemDetail } from '@/generated/types'

// Module-level shared state: metadata is fetched once per app, mirroring useExampleCounters.
const data = ref<Metadata | null>(null)
const isLoading = ref(true)
const error = ref<ProblemDetail | null>(null)
let started = false

function fetchMetadata(): Promise<void> {
  isLoading.value = true
  return getMetadata()
    .then((result: Metadata) => {
      data.value = result
      error.value = null
    })
    .catch((err: ProblemDetail) => {
      error.value = err
    })
    .finally(() => {
      isLoading.value = false
    })
}

/** Forces a new fetch (for a retry after an error). Data already loaded stays until it succeeds. */
export function reloadMetadata(): Promise<void> {
  started = true
  return fetchMetadata()
}

export function useMetadata(): {
  data: Ref<Metadata | null>
  isLoading: Ref<boolean>
  error: Ref<ProblemDetail | null>
  reload: () => Promise<void>
} {
  if (!started) {
    started = true
    void fetchMetadata()
  }
  return { data, isLoading, error, reload: reloadMetadata }
}
