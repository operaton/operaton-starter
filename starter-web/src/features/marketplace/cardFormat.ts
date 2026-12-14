import type { Example, ExampleKind } from '@/generated/types'

export interface KindStyle {
  label: string
  /** full literal class names so Tailwind's scanner keeps them */
  classes: string
}

const KIND_STYLES: Record<ExampleKind, KindStyle> = {
  example: { label: 'Example', classes: 'bg-kind-example-bg text-kind-example-fg' },
  connector: { label: 'Connector', classes: 'bg-kind-connector-bg text-kind-connector-fg' },
  plugin: { label: 'Plugin', classes: 'bg-kind-plugin-bg text-kind-plugin-fg' },
  'client-sdk': { label: 'Client SDK', classes: 'bg-kind-client-sdk-bg text-kind-client-sdk-fg' }
}

/** An entry without a kind is an example (the catalog's default). */
export function kindOf(example: Example): ExampleKind {
  return example.kind ?? 'example'
}

export function kindStyle(kind: ExampleKind): KindStyle {
  return KIND_STYLES[kind]
}

/** "PDF connector" -> "PDF", "Go External Task Client" -> "GET", "Kafka" -> "KA". */
export function monogramFor(title: string): string {
  const words = title.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0)
  const first = words[0]
  if (first === undefined) throw new Error('Cannot build a monogram from an empty title')
  if (first.length >= 2 && first.length <= 3 && first === first.toUpperCase()) return first
  const letters =
    words.length >= 2 ? words.slice(0, 3).map((w) => w.charAt(0)) : [...first].slice(0, 2)
  return letters.join('').toUpperCase()
}

/** Two-letter-max initials of a person or org name. */
export function initialsOf(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0)
  if (words.length === 0) throw new Error('Cannot build initials from an empty name')
  const letters =
    words.length >= 2
      ? [words[0]!, words[words.length - 1]!].map((w) => w.charAt(0))
      : [...words[0]!].slice(0, 2)
  return letters.join('').toUpperCase()
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-06-10" -> "10 Jun 2026". Anything else is shown as given (and warned about). */
export function formatUpdated(lastUpdated: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(lastUpdated)
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined
  if (!m || !month) {
    console.warn(`lastUpdated is not an ISO date, showing it as given: ${lastUpdated}`)
    return lastUpdated
  }
  return `${Number(m[3])} ${month} ${m[1]}`
}

/** `owner/repo` of the entry's source repository, from `sourceRepo` (the API has no owner/repo fields). */
export function repoParts(example: Example): [string, string] | null {
  const [owner, repo] = (example.sourceRepo ?? '').split('/')
  return owner && repo ? [owner, repo] : null
}

/** Raw GitHub URL of a file in the entry's source repo at the pinned SHA, or null when not buildable. */
export function rawFileUrl(example: Example, path: string): string | null {
  const parts = repoParts(example)
  if (!parts || !example.sourceRepoSha) return null
  return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${example.sourceRepoSha}/${path}`
}

/** Single emoji (or short pictographic sequence); paths and plain text are not emoji icons. */
export function isEmojiIcon(icon: string | undefined): icon is string {
  return (
    !!icon && icon.length <= 16 && !/[/.]/.test(icon) && /\p{Extended_Pictographic}/u.test(icon)
  )
}

/**
 * URL of an icon given as a repo path (e.g. "icons/kafka.svg"), at the pinned SHA.
 * Null for emoji, absent icons and icons whose URL cannot be built.
 */
export function iconImageUrl(example: Example): string | null {
  const icon = example.icon
  // emoji never contain a slash, so a slash marks a repo path
  if (!icon || !icon.includes('/')) return null
  return rawFileUrl(example, icon.replace(/^\/+/, ''))
}

/** Only http(s) URLs may become links; anything else (javascript:, data:, garbage) yields null. */
export function safeHttpUrl(url: string | undefined | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    console.warn(`Ignoring a link that is not a valid URL: ${url}`)
    return null
  }
}
