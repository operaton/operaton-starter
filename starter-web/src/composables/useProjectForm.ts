import { reactive, ref, computed, watch, type Ref } from 'vue'
import { useRouter, useRoute, type LocationQuery } from 'vue-router'
import type { Example, ProjectConfig } from '@/generated/types'
import {
  useProjectTray,
  resolveTrayItems,
  trayDependencies,
  type TrayDependency
} from '@/features/marketplace/useProjectTray'

const DEFAULTS: ProjectConfig = {
  projectType: 'PROCESS_APPLICATION',
  buildSystem: 'MAVEN',
  groupId: 'org.operaton.example',
  artifactId: 'my-process-app',
  projectName: 'My Process App',
  version: '1.0.0-SNAPSHOT',
  javaVersion: 17,
  dependencyUpdater: undefined,
  dockerCompose: false,
  githubActions: false
}

const PROJECT_TYPES = ['PROCESS_APPLICATION', 'PROCESS_ARCHIVE', 'DMN_PROJECT'] as const
const BUILD_SYSTEMS = ['MAVEN', 'GRADLE_GROOVY', 'GRADLE_KOTLIN'] as const
const JAVA_VERSIONS = [17, 21, 25] as const
const DEPLOYMENT_TARGETS = ['TOMCAT', 'STANDALONE_ENGINE'] as const
const DEPENDENCY_UPDATERS = ['DEPENDABOT', 'RENOVATE'] as const

/** ProjectConfig.dependencies maxItems in openapi.yaml */
export const MAX_DEPENDENCIES = 30

/** The repeatable query param that carries the tray keys (`owner/repo/id`) in a shareable link. */
export const EXTENSIONS_PARAM = 'extensions'

/**
 * The /configure query for a config and the tray keys: every form field as a string, plus one
 * repeatable `extensions` entry per tray key. `dependencies` is never put in the link: it is
 * derived from the tray and the project type when the link is opened.
 */
export function configureQuery(
  config: ProjectConfig,
  extensionKeys: string[]
): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {}
  for (const [key, value] of Object.entries(config)) {
    if (key === 'dependencies') continue
    if (value !== undefined && value !== null) {
      query[key] = String(value)
    }
  }
  if (extensionKeys.length > 0) query[EXTENSIONS_PARAM] = [...extensionKeys]
  return query
}

/** The same query as a URLSearchParams string (repeatable params repeated). */
export function configureSearch(config: ProjectConfig, extensionKeys: string[]): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(configureQuery(config, extensionKeys))) {
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v))
    else params.set(key, value)
  }
  return params.toString()
}

// Validation
const GROUP_ID_RE = /^[a-zA-Z][a-zA-Z0-9.-]*$/
const ARTIFACT_ID_RE = /^[a-zA-Z][a-zA-Z0-9-]*$/

interface FormErrors {
  groupId?: string
  artifactId?: string
  projectName?: string
  version?: string
  projectType?: string
  buildSystem?: string
  javaVersion?: string
  deploymentTarget?: string
  dependencyUpdater?: string
  extensions?: string
}

/**
 * The configurator form. `catalog` is the current marketplace catalog, or null while it is loading
 * or failed to load; the extensions in the project tray are resolved against it.
 */
export function useProjectForm(catalog: Ref<Example[] | null>) {
  const router = useRouter()
  const route = useRoute()
  const tray = useProjectTray()

  const form = reactive<ProjectConfig>({ ...DEFAULTS })
  const lastArchiveDeploymentTarget = ref<ProjectConfig['deploymentTarget']>()
  const lastNonArchiveGithubActions = ref(DEFAULTS.githubActions ?? false)

  // Two-step build system selection (FR10)
  // 'maven' | 'gradle' — the top-level category choice
  const buildSystemCategory = ref<'maven' | 'gradle'>(
    DEFAULTS.buildSystem === 'MAVEN' ? 'maven' : 'gradle'
  )
  // The Gradle DSL sub-option (only relevant when buildSystemCategory === 'gradle')
  const gradleDsl = ref<'GRADLE_GROOVY' | 'GRADLE_KOTLIN' | null>(
    DEFAULTS.buildSystem === 'GRADLE_GROOVY'
      ? 'GRADLE_GROOVY'
      : DEFAULTS.buildSystem === 'GRADLE_KOTLIN'
        ? 'GRADLE_KOTLIN'
        : null
  )

  // Sync two-step state → form.buildSystem
  watch(
    [buildSystemCategory, gradleDsl],
    ([category, dsl]) => {
      if (category === 'maven') {
        form.buildSystem = 'MAVEN'
      } else if (dsl) {
        form.buildSystem = dsl
      }
      // If gradle selected but no DSL yet, form.buildSystem stays stale until DSL is chosen
    },
    { immediate: false }
  )

  // Whether the project type was provided via query param (gallery arrival or shareable link)
  const isProjectTypeFromQuery = ref(false)

  function isOneOf<T extends readonly string[]>(value: string, options: T): value is T[number] {
    return options.includes(value as T[number])
  }

  const extensionKeys = computed(() => tray.items.value.map((i) => i.key))

  function queryFromForm(): Record<string, string | string[]> {
    return configureQuery(form, extensionKeys.value)
  }

  // The tray resolved against the catalog, with the coordinate chosen for the project type.
  const extensions = computed<TrayDependency[]>(() =>
    trayDependencies(resolveTrayItems(tray.items.value, catalog.value), form.projectType)
  )
  const dependencies = computed<string[]>(() => [
    ...new Set(extensions.value.flatMap((e) => (e.status === 'ok' && e.gav ? [e.gav] : [])))
  ])

  /** What generate and preview send: the form plus the dependencies of the resolved tray. */
  const requestConfig = computed<ProjectConfig>(() =>
    dependencies.value.length > 0 ? { ...form, dependencies: dependencies.value } : { ...form }
  )

  // A link's extensions applied before the catalog loaded get their snapshots refreshed once it is
  // there (real titles and coordinates). Only the keys still in the tray are refreshed, so an item
  // the user removed (or added) while the catalog was loading stays removed (or added).
  let extensionsAwaitingCatalog = false
  watch(catalog, (current) => {
    if (current !== null && extensionsAwaitingCatalog) {
      tray.replaceWith(extensionKeys.value, current)
      extensionsAwaitingCatalog = false
    }
  })

  watch(
    () => form.projectType,
    (projectType, previousProjectType) => {
      if (projectType === 'PROCESS_ARCHIVE') {
        if (previousProjectType !== 'PROCESS_ARCHIVE') {
          lastNonArchiveGithubActions.value = form.githubActions ?? false
        }
        form.githubActions = false
        if (!form.deploymentTarget && lastArchiveDeploymentTarget.value) {
          form.deploymentTarget = lastArchiveDeploymentTarget.value
        }
        return
      }

      if (form.deploymentTarget) {
        lastArchiveDeploymentTarget.value = form.deploymentTarget
        delete form.deploymentTarget
      }

      form.githubActions = lastNonArchiveGithubActions.value
    },
    { immediate: true }
  )

  // Initialize from URL query params
  function initFromQuery(rawQuery: LocationQuery | Record<string, string>) {
    // a repeated param counts with its first value, except the repeatable extensions param
    const query: Record<string, string> = {}
    for (const [key, value] of Object.entries(rawQuery)) {
      const first = Array.isArray(value) ? value[0] : value
      if (typeof first === 'string') query[key] = first
    }
    const rawExtensions = rawQuery[EXTENSIONS_PARAM]
    const extensionValues = Array.isArray(rawExtensions) ? rawExtensions : [rawExtensions]
    const linkKeys = extensionValues
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.trim())
      .filter((v) => v.length > 0)
    // with keys, the link decides the tray; without the param (or only empty values) the tray stays
    if (linkKeys.length > 0) {
      tray.replaceWith(linkKeys, catalog.value)
      extensionsAwaitingCatalog = catalog.value === null
    }

    if (query.projectType && isOneOf(query.projectType, PROJECT_TYPES)) {
      form.projectType = query.projectType
      isProjectTypeFromQuery.value = true
    }
    if (query.buildSystem && isOneOf(query.buildSystem, BUILD_SYSTEMS)) {
      form.buildSystem = query.buildSystem
      // Sync two-step state from loaded buildSystem
      if (query.buildSystem === 'MAVEN') {
        buildSystemCategory.value = 'maven'
        gradleDsl.value = null
      } else if (query.buildSystem === 'GRADLE_GROOVY') {
        buildSystemCategory.value = 'gradle'
        gradleDsl.value = 'GRADLE_GROOVY'
      } else if (query.buildSystem === 'GRADLE_KOTLIN') {
        buildSystemCategory.value = 'gradle'
        gradleDsl.value = 'GRADLE_KOTLIN'
      }
    }
    if (query.groupId && GROUP_ID_RE.test(query.groupId)) {
      form.groupId = query.groupId
    }
    if (query.artifactId && ARTIFACT_ID_RE.test(query.artifactId)) {
      form.artifactId = query.artifactId
    }
    if (query.projectName?.trim()) {
      form.projectName = query.projectName
    }
    if (query.javaVersion) {
      const javaVersion = Number(query.javaVersion)
      if (JAVA_VERSIONS.includes(javaVersion as (typeof JAVA_VERSIONS)[number])) {
        form.javaVersion = javaVersion as ProjectConfig['javaVersion']
      }
    }
    if (query.deploymentTarget && isOneOf(query.deploymentTarget, DEPLOYMENT_TARGETS)) {
      form.deploymentTarget = query.deploymentTarget
    }
    if (query.dependencyUpdater && isOneOf(query.dependencyUpdater, DEPENDENCY_UPDATERS)) {
      form.dependencyUpdater = query.dependencyUpdater
    }
    if (query.dockerCompose === 'true' || query.dockerCompose === 'false') {
      form.dockerCompose = query.dockerCompose === 'true'
    }
    if (query.githubActions === 'true' || query.githubActions === 'false') {
      form.githubActions = query.githubActions === 'true'
    }

    if (form.projectType === 'PROCESS_ARCHIVE') {
      form.githubActions = false
    } else {
      delete form.deploymentTarget
    }
  }

  // Shareable URL
  const shareableUrl = computed(
    () => `${window.location.origin}/configure?${configureSearch(form, extensionKeys.value)}`
  )

  // Validation
  const errors = computed<FormErrors>(() => {
    const e: FormErrors = {}
    if (!GROUP_ID_RE.test(form.groupId)) e.groupId = 'Use letters, numbers, dots, and hyphens only'
    if (!ARTIFACT_ID_RE.test(form.artifactId))
      e.artifactId = 'Use letters, numbers, and hyphens only'
    if (!form.projectName?.trim()) e.projectName = 'Project name is required'
    if (!form.version?.trim() || /\s/.test(form.version))
      e.version = 'Version is required and must not contain whitespace'
    if (!isOneOf(form.projectType, PROJECT_TYPES)) {
      e.projectType = 'Select a supported project type'
    }
    if (!isOneOf(form.buildSystem, BUILD_SYSTEMS)) {
      e.buildSystem = 'Select a supported build system'
    }
    if (buildSystemCategory.value === 'gradle' && !gradleDsl.value) {
      e.buildSystem = 'Select a Gradle DSL (Groovy or Kotlin)'
    }
    if (!JAVA_VERSIONS.includes(form.javaVersion as (typeof JAVA_VERSIONS)[number])) {
      e.javaVersion = 'Select Java 17, 21, or 25'
    }
    if (form.projectType === 'PROCESS_ARCHIVE' && !form.deploymentTarget) {
      e.deploymentTarget = 'Deployment target is required for Process Archive'
    }
    if (form.deploymentTarget && !isOneOf(form.deploymentTarget, DEPLOYMENT_TARGETS)) {
      e.deploymentTarget = 'Select a supported deployment target'
    }
    if (form.dependencyUpdater && !isOneOf(form.dependencyUpdater, DEPENDENCY_UPDATERS)) {
      e.dependencyUpdater = 'Select a supported dependency updater'
    }
    if (extensions.value.some((x) => x.status === 'unresolved')) {
      e.extensions =
        'The marketplace catalog is not available, so the extensions cannot be added yet. Load it again, or remove them.'
    } else if (dependencies.value.length > MAX_DEPENDENCIES) {
      e.extensions = `A generated project takes at most ${MAX_DEPENDENCIES} extensions; remove ${dependencies.value.length - MAX_DEPENDENCIES}.`
    } else {
      const versionsByArtifact = new Map<string, Set<string>>()
      for (const gav of dependencies.value) {
        const ga = gav.slice(0, gav.lastIndexOf(':'))
        const versions = versionsByArtifact.get(ga) ?? new Set<string>()
        versions.add(gav)
        versionsByArtifact.set(ga, versions)
      }
      const clash = [...versionsByArtifact].find(([, versions]) => versions.size > 1)
      if (clash) {
        e.extensions = `${clash[0]} is added in two versions; remove one of the extensions that bring it.`
      }
    }
    return e
  })

  const isValid = computed(() => Object.keys(errors.value).length === 0)

  function syncQuery() {
    void router.replace({ path: route.path, query: queryFromForm() })
  }
  watch(form, syncQuery, { deep: true })
  watch(extensionKeys, syncQuery)

  return {
    form,
    errors,
    isValid,
    shareableUrl,
    initFromQuery,
    router,
    route,
    isProjectTypeFromQuery,
    buildSystemCategory,
    gradleDsl,
    tray,
    extensionKeys,
    extensions,
    dependencies,
    requestConfig
  }
}
