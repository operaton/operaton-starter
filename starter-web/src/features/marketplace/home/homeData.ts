import type { Example, ExampleCounter, ExampleKind } from '@/generated/types'
import { sortExamples } from '@/features/examples/gallerySort'
import { kindOf, repoParts } from '../cardFormat'
import { logoForEntry, techStrip, type TechIcon } from '../techLogos'

export type CountsFor = (example: Example) => ExampleCounter | null

/**
 * Entries best first: by downloads when the counters know at least one entry,
 * otherwise by lastUpdated (newest first). Never invents a number.
 */
export function rankEntries(entries: Example[], countsFor: CountsFor): Example[] {
  const haveCounts = entries.some((e) => countsFor(e) !== null)
  return sortExamples(entries, haveCounts ? 'downloads' : 'updated', countsFor)
}

export function countByKind(entries: Example[], kind: ExampleKind): number {
  return entries.filter((e) => kindOf(e) === kind).length
}

export function detailPathOf(entry: Example): string | null {
  const parts = repoParts(entry)
  return parts ? `/catalog/${parts[0]}/${parts[1]}/${entry.id}` : null
}

export interface PopularPill {
  entry: Example
  logo: TechIcon
  path: string | null
}

/** Top entries that have a logo, at most one pill per logo, in rank order. */
export function popularPills(ranked: Example[], limit = 5): PopularPill[] {
  const seen = new Set<string>()
  const out: PopularPill[] = []
  for (const entry of ranked) {
    const logo = logoForEntry(entry)
    if (!logo || seen.has(logo.slug)) continue
    seen.add(logo.slug)
    out.push({ entry, logo, path: detailPathOf(entry) })
    if (out.length === limit) break
  }
  return out
}

/** The most frequent technologies across the catalog (each entry counts a technology once). */
export function mosaicLogos(entries: Example[], limit = 12): TechIcon[] {
  const counts = new Map<string, { icon: TechIcon; n: number }>()
  for (const entry of entries) {
    const icons = new Map<string, TechIcon>()
    const main = logoForEntry(entry)
    if (main) icons.set(main.slug, main)
    for (const icon of techStrip(entry)) icons.set(icon.slug, icon)
    for (const [slug, icon] of icons) {
      const current = counts.get(slug)
      if (current) current.n += 1
      else counts.set(slug, { icon, n: 1 })
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n || a.icon.slug.localeCompare(b.icon.slug))
    .slice(0, limit)
    .map((c) => c.icon)
}

/** Kind label plus the first integration or BPMN concept. */
export function connectorTags(entry: Example, kindLabel: string): string[] {
  const extra = entry.integrations?.[0] ?? entry.bpmnConcepts?.[0]
  return extra ? [kindLabel, extra] : [kindLabel]
}
