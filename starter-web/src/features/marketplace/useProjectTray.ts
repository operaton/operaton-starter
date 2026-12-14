import { ref, computed, type Ref, type ComputedRef } from 'vue'
import type { Coordinate, Example } from '@/generated/types'
import { gradleSnippet, mavenDependencySnippet } from '@/features/examples/installSnippet'
import { stripNulls } from '@/generated/api'
import { logoForEntry } from './techLogos'

const STORAGE_KEY = 'operaton-starter.tray'

export type TrayBuildSystem = 'maven' | 'gradle-groovy' | 'gradle-kotlin'

export interface TrayItem {
  /** `${sourceRepo}/${id}` */
  key: string
  title: string
  /** Maven coordinates only */
  coordinates: Coordinate[]
  logoSlug?: string
}

const COORDINATE_TYPES = ['maven', 'npm', 'pypi', 'crates', 'go']

function isCoordinate(v: unknown): v is Coordinate {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.type === 'string' &&
    COORDINATE_TYPES.includes(o.type) &&
    typeof o.name === 'string' &&
    (o.version === undefined || typeof o.version === 'string')
  )
}

function isTrayItem(v: unknown): v is TrayItem {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.key === 'string' &&
    typeof o.title === 'string' &&
    Array.isArray(o.coordinates) &&
    o.coordinates.every(isCoordinate) &&
    (o.logoSlug === undefined || typeof o.logoSlug === 'string')
  )
}

function read(): TrayItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) return []
    // earlier versions stored the server's JSON nulls; null means absent
    const parsed: unknown = stripNulls(JSON.parse(raw))
    if (!Array.isArray(parsed)) {
      console.warn(`${STORAGE_KEY} in localStorage is not an array; ignoring it`)
      return []
    }
    const valid = parsed.filter(isTrayItem)
    if (valid.length !== parsed.length) {
      console.warn(
        `${STORAGE_KEY} in localStorage had ${parsed.length - valid.length} invalid entries; dropped them`
      )
    }
    return valid
  } catch (e) {
    console.warn('Could not read the project tray from localStorage; keeping it in memory only', e)
    return []
  }
}

// Module-level shared state: every card and the tray view see the same items.
const items = ref<TrayItem[]>(read())

function write(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.value))
  } catch (e) {
    console.warn('Could not persist the project tray to localStorage; keeping it in memory only', e)
  }
}

/** Entry key `${sourceRepo}/${id}`; throws when the entry has no sourceRepo. */
export function trayKey(example: Example): string {
  if (!example.sourceRepo) {
    throw new Error(`Example ${example.id} has no sourceRepo; cannot add it to the project tray`)
  }
  return `${example.sourceRepo}/${example.id}`
}

/** Maven coordinates an entry contributes to the tray. */
export function mavenCoordinates(example: Example): Coordinate[] {
  return (example.coordinates ?? []).filter((c) => c.type === 'maven')
}

export function trayItemFor(example: Example): TrayItem {
  const logo = logoForEntry(example)
  return {
    key: trayKey(example),
    title: example.title,
    coordinates: mavenCoordinates(example),
    ...(logo ? { logoSlug: logo.slug } : {})
  }
}

export type ResolvedStatus = 'ok' | 'missing' | 'no-maven' | 'unresolved'

/** A stored tray item resolved against the CURRENT catalog. */
export interface ResolvedTrayItem {
  key: string
  /** current title, or the stored snapshot's title when the entry is gone or the catalog unknown */
  title: string
  logoSlug?: string
  /** current Maven coordinates; empty unless status is 'ok' */
  coordinates: Coordinate[]
  /**
   * ok: in the catalog with Maven coordinates; missing: no longer in the catalog;
   * no-maven: still listed but without a Maven coordinate; unresolved: catalog not loaded
   */
  status: ResolvedStatus
}

/**
 * Resolves stored items against the current catalog. The stored snapshot is only used for the
 * title of entries that can't be resolved; coordinates always come from the catalog.
 * `catalog` null means the catalog is not available (loading or failed).
 */
export function resolveTrayItems(items: TrayItem[], catalog: Example[] | null): ResolvedTrayItem[] {
  const byKey = new Map<string, Example>()
  for (const e of catalog ?? []) {
    if (e.sourceRepo) byKey.set(`${e.sourceRepo}/${e.id}`, e)
  }
  return items.map((item): ResolvedTrayItem => {
    if (catalog === null) {
      return {
        key: item.key,
        title: item.title,
        coordinates: [],
        status: 'unresolved',
        ...(item.logoSlug ? { logoSlug: item.logoSlug } : {})
      }
    }
    const entry = byKey.get(item.key)
    if (!entry) {
      return {
        key: item.key,
        title: item.title,
        coordinates: [],
        status: 'missing',
        ...(item.logoSlug ? { logoSlug: item.logoSlug } : {})
      }
    }
    const coordinates = mavenCoordinates(entry)
    const logo = logoForEntry(entry)
    return {
      key: item.key,
      title: entry.title,
      coordinates,
      status: coordinates.length > 0 ? 'ok' : 'no-maven',
      ...(logo ? { logoSlug: logo.slug } : {})
    }
  })
}

export function useProjectTray(): {
  items: Ref<TrayItem[]>
  count: ComputedRef<number>
  add: (item: TrayItem) => void
  remove: (key: string) => void
  has: (key: string) => boolean
  clear: () => void
  /** Snippets of the items that resolve in `catalog`; others are excluded. */
  snippetsFor: (buildSystem: TrayBuildSystem, catalog: Example[] | null) => string
} {
  function add(item: TrayItem): void {
    if (item.coordinates.length === 0) {
      throw new Error(`Tray item ${item.key} has no Maven coordinates`)
    }
    if (items.value.some((i) => i.key === item.key)) return
    items.value = [...items.value, item]
    write()
  }

  function remove(key: string): void {
    items.value = items.value.filter((i) => i.key !== key)
    write()
  }

  function has(key: string): boolean {
    return items.value.some((i) => i.key === key)
  }

  function clear(): void {
    items.value = []
    write()
  }

  function snippetsFor(buildSystem: TrayBuildSystem, catalog: Example[] | null): string {
    const coords = resolveTrayItems(items.value, catalog).flatMap((i) => i.coordinates)
    switch (buildSystem) {
      case 'maven':
        return coords.map(mavenDependencySnippet).join('\n')
      case 'gradle-groovy':
        return coords.map((c) => gradleSnippet(c, 'groovy')).join('\n')
      case 'gradle-kotlin':
        return coords.map((c) => gradleSnippet(c, 'kotlin')).join('\n')
    }
  }

  return { items, count: computed(() => items.value.length), add, remove, has, clear, snippetsFor }
}
