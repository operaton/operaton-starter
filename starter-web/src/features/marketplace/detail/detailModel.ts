import type { Example, ExampleKind } from '@/generated/types'
import { logoForKey, type TechIcon } from '../techLogos'
import { kindOf, repoParts } from '../cardFormat'

export type BuildChoice = 'maven' | 'gradle-groovy' | 'gradle-kotlin'

export const BUILD_CHOICES: ReadonlyArray<{ value: BuildChoice; label: string }> = [
  { value: 'maven', label: 'Maven' },
  { value: 'gradle-groovy', label: 'Gradle Groovy' },
  { value: 'gradle-kotlin', label: 'Gradle Kotlin' }
]

export const KIND_PLURAL: Record<ExampleKind, string> = {
  example: 'Examples',
  connector: 'Connectors',
  plugin: 'Plugins',
  'client-sdk': 'Client SDKs'
}

/** The catalog entry for /catalog/:owner/:repo/:id, or undefined when there is none. */
export function findEntry(
  examples: readonly Example[],
  owner: string,
  repo: string,
  id: string
): Example | undefined {
  return examples.find((e) => {
    const parts = repoParts(e)
    return e.id === id && parts !== null && parts[0] === owner && parts[1] === repo
  })
}

export function sameEntry(a: Example, b: Example): boolean {
  const pa = repoParts(a)
  const pb = repoParts(b)
  return a.id === b.id && pa?.[0] === pb?.[0] && pa?.[1] === pb?.[1]
}

function keysOf(entry: Example): Set<string> {
  return new Set([entry.id, ...(entry.integrations ?? [])])
}

/** Up to `limit` examples that share an integration with the entry or reference its id. */
export function examplesUsing(entry: Example, all: readonly Example[], limit = 4): Example[] {
  if (kindOf(entry) === 'example') return []
  const keys = keysOf(entry)
  return all
    .filter((e) => kindOf(e) === 'example' && !sameEntry(e, entry))
    .filter(
      (e) => (e.integrations ?? []).some((i) => keys.has(i)) || e.id.split('-').includes(entry.id)
    )
    .slice(0, limit)
}

export interface TogetherItem {
  key: string
  label: string
  icon: TechIcon | undefined
}

/** Integrations that most often co-occur with the entry's own across the catalog. */
export function oftenUsedTogether(
  entry: Example,
  all: readonly Example[],
  limit = 5
): TogetherItem[] {
  const own = keysOf(entry)
  const counts = new Map<string, number>()
  for (const other of all) {
    if (sameEntry(other, entry)) continue
    const theirs = other.integrations ?? []
    if (!theirs.some((i) => own.has(i))) continue
    for (const i of theirs) {
      if (!own.has(i)) counts.set(i, (counts.get(i) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key]) => {
      const icon = logoForKey(key)
      return { key, label: icon ? icon.title : key, icon }
    })
}

export interface CompatRow {
  label: string
  value: string
}

/** Orders minor versions ("2.10" after "2.9") by their numeric parts. */
function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/**
 * The compatible Operaton versions for display: one or two as a list ("2.1, 2.2"), more as a range
 * from the oldest to the newest ("2.0 - 2.2").
 */
export function formatVersionRange(versions: readonly string[]): string {
  const sorted = [...new Set(versions)].sort(compareVersions)
  if (sorted.length > 2) return `${sorted[0]} - ${sorted[sorted.length - 1]}`
  return sorted.join(', ')
}

/** "Apache Kafka 3.9, Confluent Schema Registry": each technology with its version, when known. */
export function formatTechnologies(technologies: NonNullable<Example['technologies']>): string {
  return technologies.map((t) => (t.version ? `${t.name} ${t.version}` : t.name)).join(', ')
}

/**
 * Compatibility rows; a value the entry does not carry has no row. The Operaton version comes from
 * the compatibility list when the entry has one; Requires names the adapted technologies when the
 * entry has them, else the free-form requires text.
 */
export function compatibilityRows(entry: Example): CompatRow[] {
  const rows: CompatRow[] = []
  const add = (label: string, value: string | number | undefined) => {
    if (value !== undefined && value !== '') rows.push({ label, value: String(value) })
  }
  const versions = entry.operatonVersions
  add('Operaton version', versions?.length ? formatVersionRange(versions) : entry.operatonVersion)
  add('Java', entry.javaVersion)
  add('Runtime', entry.runtime)
  const technologies = entry.technologies
  add('Requires', technologies?.length ? formatTechnologies(technologies) : entry.requires)
  return rows
}
