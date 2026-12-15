import { ref, computed, type Ref, type ComputedRef } from 'vue'
import type { Coordinate, Example, ProjectConfig } from '@/generated/types'
import { gradleSnippet, mavenDependencySnippet } from '@/features/examples/installSnippet'
import { stripNulls } from '@/generated/api'
import { logoForEntry, type TechIcon } from './techLogos'
import { isEmojiIcon } from './cardFormat'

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

/**
 * The tile picture of a tray item: the entry's technology logo, else its emoji icon, else nothing
 * (the caller shows initials). `entry` undefined: not in the current catalog.
 */
export function trayTile(entry: Example | undefined): { logo?: TechIcon; emoji?: string } {
  if (!entry) return {}
  const logo = logoForEntry(entry)
  if (logo) return { logo }
  return isEmojiIcon(entry.icon) ? { emoji: entry.icon } : {}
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

export type GeneratorProjectType = ProjectConfig['projectType']

/** Same pattern as ProjectConfig.dependencies in openapi.yaml; the server validates again. */
export const DEPENDENCY_RE = /^[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+$/

/** Project types whose generated build is a Spring Boot application. */
const SPRING_BOOT_TYPES: ReadonlySet<GeneratorProjectType> = new Set([
  'PROCESS_APPLICATION',
  'DMN_PROJECT'
])

function artifactIdOf(c: Coordinate): string | null {
  const parts = c.name.split(':')
  return parts.length === 2 && parts[0] && parts[1] ? parts[1] : null
}

/**
 * A Maven coordinate is a Spring Boot starter by its artifactId suffix, or by a catalog label that
 * is exactly "Spring Boot starter" (a label that merely mentions Spring Boot does not count).
 */
export function isSpringBootStarter(c: Coordinate): boolean {
  const artifactId = artifactIdOf(c)
  return (
    (artifactId !== null && artifactId.endsWith('-spring-boot-starter')) ||
    (c.label !== undefined && c.label.trim().toLowerCase() === 'spring boot starter')
  )
}

/**
 * The dependency an entry contributes to a generated project of `projectType`.
 * ok: send `gav`; no-version: the catalog has no version, so it can't be generated;
 * starter-only: a process archive can't use a Spring Boot starter and there is no plain artifact;
 * invalid-coordinate: the catalog name is not groupId:artifactId (or the GAV fails the API pattern);
 * no-maven: the entry has no Maven coordinate at all.
 */
export type DependencyChoice =
  | { status: 'ok'; coordinate: Coordinate; artifactId: string; gav: string }
  | { status: 'no-version'; coordinate: Coordinate; artifactId: string }
  | { status: 'starter-only'; coordinate: Coordinate; artifactId: string }
  | { status: 'invalid-coordinate'; coordinate: Coordinate }
  | { status: 'no-maven' }

/** Same rule as dependencyFor, on an entry's Maven coordinates. */
export function dependencyForCoordinates(
  coordinates: Coordinate[],
  projectType: GeneratorProjectType
): DependencyChoice {
  const maven = coordinates.filter((c) => c.type === 'maven')
  if (maven.length === 0) return { status: 'no-maven' }
  const starter = maven.find(isSpringBootStarter)
  const plain = maven.find((c) => !isSpringBootStarter(c))
  let chosen: Coordinate
  if (SPRING_BOOT_TYPES.has(projectType)) {
    chosen = starter ?? maven[0]!
  } else if (plain) {
    chosen = plain
  } else {
    const only = maven[0]!
    const artifactId = artifactIdOf(only)
    return artifactId === null
      ? { status: 'invalid-coordinate', coordinate: only }
      : { status: 'starter-only', coordinate: only, artifactId }
  }
  const artifactId = artifactIdOf(chosen)
  if (artifactId === null) return { status: 'invalid-coordinate', coordinate: chosen }
  if (!chosen.version) return { status: 'no-version', coordinate: chosen, artifactId }
  const gav = `${chosen.name}:${chosen.version}`
  if (!DEPENDENCY_RE.test(gav)) return { status: 'invalid-coordinate', coordinate: chosen }
  return { status: 'ok', coordinate: chosen, artifactId, gav }
}

/**
 * Which Maven coordinate of a catalog entry a generated project gets: Spring Boot project types
 * (PROCESS_APPLICATION, DMN_PROJECT) take the Spring Boot starter when there is one, else the
 * plain artifact; PROCESS_ARCHIVE takes the plain (non-starter) artifact.
 */
export function dependencyFor(entry: Example, projectType: GeneratorProjectType): DependencyChoice {
  return dependencyForCoordinates(mavenCoordinates(entry), projectType)
}

/** A tray item as the generator sees it for the current project type. */
export interface TrayDependency {
  key: string
  title: string
  logoSlug?: string
  /** ok: sent as `gav`; every other status is shown and NOT sent */
  status: Exclude<ResolvedStatus, 'ok'> | DependencyChoice['status']
  /** the chosen artifactId, when one could be chosen */
  artifactId?: string
  gav?: string
}

export function trayDependencies(
  resolved: ResolvedTrayItem[],
  projectType: GeneratorProjectType
): TrayDependency[] {
  return resolved.map((item): TrayDependency => {
    const base = {
      key: item.key,
      title: item.title,
      ...(item.logoSlug ? { logoSlug: item.logoSlug } : {})
    }
    if (item.status !== 'ok') return { ...base, status: item.status }
    const choice = dependencyForCoordinates(item.coordinates, projectType)
    switch (choice.status) {
      case 'ok':
        return { ...base, status: 'ok', artifactId: choice.artifactId, gav: choice.gav }
      case 'no-version':
      case 'starter-only':
        return { ...base, status: choice.status, artifactId: choice.artifactId }
      case 'invalid-coordinate':
      case 'no-maven':
        return { ...base, status: choice.status }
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
  /**
   * Sets the tray to exactly `keys` (a shared generator link). Entries found in `catalog` get their
   * current title and coordinates; others keep an existing snapshot, or show the key as title and
   * resolve as missing/unresolved, so nothing from the link disappears silently.
   */
  replaceWith: (keys: string[], catalog: Example[] | null) => void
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

  function replaceWith(keys: string[], catalog: Example[] | null): void {
    const byKey = new Map<string, Example>()
    for (const e of catalog ?? []) {
      if (e.sourceRepo) byKey.set(trayKey(e), e)
    }
    const next = [...new Set(keys)].map((key): TrayItem => {
      const entry = byKey.get(key)
      if (entry) return trayItemFor(entry)
      const existing = items.value.find((i) => i.key === key)
      return existing ?? { key, title: key, coordinates: [] }
    })
    items.value = next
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

  return {
    items,
    count: computed(() => items.value.length),
    add,
    remove,
    has,
    clear,
    replaceWith,
    snippetsFor
  }
}
