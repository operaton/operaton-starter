import { ref, type Ref } from 'vue'
import {
  getExampleCounters,
  likeExample,
  recordExampleInstall,
  unlikeExample
} from '@/generated/api'
import type { Example, ExampleCounter, ProblemDetail } from '@/generated/types'

const LIKED_KEY = 'operaton-starter.liked'

// Module-level shared state: counters are fetched once per app, like useMetadata but shared by all cards.
const available = ref(false)
const counters = ref<Record<string, ExampleCounter>>({})
const error = ref<ProblemDetail | null>(null)
const liked = ref<string[]>(readLiked())
let started = false
// Entries with a like or unlike request in flight: clicks on them are ignored until it settles,
// so a fast double click cannot interleave a like and an unlike and corrupt their rollbacks.
const pending = new Set<string>()

function readLiked(): string[] {
  try {
    const raw = localStorage.getItem(LIKED_KEY)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      console.warn(`${LIKED_KEY} in localStorage is not an array; ignoring it`)
      return []
    }
    return parsed.filter((v): v is string => typeof v === 'string')
  } catch (e) {
    console.warn('Could not read liked entries from localStorage; keeping them in memory only', e)
    return []
  }
}

function writeLiked(): void {
  try {
    localStorage.setItem(LIKED_KEY, JSON.stringify(liked.value))
  } catch (e) {
    console.warn('Could not persist liked entries to localStorage; keeping them in memory only', e)
  }
}

function toProblem(err: unknown, title: string): ProblemDetail {
  if (typeof err === 'object' && err !== null && 'title' in err && typeof err.title === 'string') {
    return err as ProblemDetail
  }
  return {
    type: 'about:blank',
    title,
    status: 0,
    detail: err instanceof Error ? err.message : String(err)
  }
}

function entryKey(example: Example): string | null {
  return example.sourceRepo ? `${example.sourceRepo}/${example.id}` : null
}

function splitRepo(example: Example): [string, string] {
  const [owner, repo] = (example.sourceRepo ?? '').split('/')
  if (!owner || !repo) {
    throw new Error(`Example ${example.id} has no valid sourceRepo (owner/repo)`)
  }
  return [owner, repo]
}

function adjust(key: string, field: keyof ExampleCounter, delta: number): void {
  const current = counters.value[key] ?? { likes: 0, downloads: 0 }
  counters.value = {
    ...counters.value,
    [key]: { ...current, [field]: Math.max(0, current[field] + delta) }
  }
}

function load(): void {
  if (started) return
  started = true
  getExampleCounters()
    .then((result) => {
      available.value = result.available
      counters.value = result.counters
    })
    .catch((err: unknown) => {
      available.value = false
      error.value = toProblem(err, 'Counts are unavailable')
      console.warn('Could not load example counters', err)
    })
}

export function useExampleCounters(): {
  available: Ref<boolean>
  error: Ref<ProblemDetail | null>
  countsFor: (example: Example) => ExampleCounter | null
  isLiked: (example: Example) => boolean
  like: (example: Example) => Promise<void>
  unlike: (example: Example) => Promise<void>
  toggleLike: (example: Example) => Promise<void>
  bumpDownload: (example: Example) => void
  recordInstall: (example: Example) => Promise<void>
} {
  load()

  function countsFor(example: Example): ExampleCounter | null {
    const key = entryKey(example)
    if (!available.value || key === null) return null
    const entry = counters.value[key]
    // A missing key means unknown (the server stores real zeros), so show it as unavailable.
    return entry ? { likes: entry.likes, downloads: entry.downloads } : null
  }

  function isLiked(example: Example): boolean {
    const key = entryKey(example)
    return key !== null && liked.value.includes(key)
  }

  async function like(example: Example): Promise<void> {
    const key = entryKey(example)
    if (!available.value || key === null || pending.has(key) || isLiked(example)) return
    const [owner, repo] = splitRepo(example)
    pending.add(key)
    liked.value = [...liked.value, key]
    adjust(key, 'likes', 1)
    writeLiked()
    try {
      await likeExample(owner, repo, example.id)
    } catch (err) {
      liked.value = liked.value.filter((k) => k !== key)
      adjust(key, 'likes', -1)
      writeLiked()
      error.value = toProblem(err, 'Could not record your like')
    } finally {
      pending.delete(key)
    }
  }

  async function unlike(example: Example): Promise<void> {
    const key = entryKey(example)
    if (!available.value || key === null || pending.has(key) || !isLiked(example)) return
    const [owner, repo] = splitRepo(example)
    pending.add(key)
    liked.value = liked.value.filter((k) => k !== key)
    adjust(key, 'likes', -1)
    writeLiked()
    try {
      await unlikeExample(owner, repo, example.id)
    } catch (err) {
      liked.value = [...liked.value, key]
      adjust(key, 'likes', 1)
      writeLiked()
      error.value = toProblem(err, 'Could not take back your like')
    } finally {
      pending.delete(key)
    }
  }

  function toggleLike(example: Example): Promise<void> {
    return isLiked(example) ? unlike(example) : like(example)
  }

  function bumpDownload(example: Example): void {
    const key = entryKey(example)
    if (!available.value || key === null || counters.value[key] === undefined) return
    adjust(key, 'downloads', 1)
  }

  async function recordInstall(example: Example): Promise<void> {
    if (!available.value) return
    const [owner, repo] = splitRepo(example)
    try {
      await recordExampleInstall(owner, repo, example.id)
      bumpDownload(example)
    } catch (err) {
      error.value = toProblem(err, 'Could not record the install')
    }
  }

  return {
    available,
    error,
    countsFor,
    isLiked,
    like,
    unlike,
    toggleLike,
    bumpDownload,
    recordInstall
  }
}

/** Formats a count compactly: 999 -> "999", 2100 -> "2.1k", 1500000 -> "1.5M". */
export function formatCount(n: number): string {
  if (n < 1000) return String(n)
  const [value, suffix] = n < 1_000_000 ? [n / 1000, 'k'] : [n / 1_000_000, 'M']
  const text =
    value >= 100 ? Math.round(value).toString() : (Math.floor(value * 10) / 10).toString()
  return `${text}${suffix}`
}
