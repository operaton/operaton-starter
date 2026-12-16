export type TagCategory =
  | 'BPMN_CONCEPT'
  | 'TECHNOLOGY'
  | 'PLATFORM'
  | 'STANDARD'
  | 'RUNTIME'
  | 'BUILD_SYSTEM'
  | 'COMPLEXITY'

export interface Tag {
  label: string
  category: TagCategory
}

export interface ProjectConfig {
  projectType: 'PROCESS_APPLICATION' | 'PROCESS_ARCHIVE' | 'DMN_PROJECT'
  buildSystem: 'MAVEN' | 'GRADLE_GROOVY' | 'GRADLE_KOTLIN'
  groupId: string
  artifactId: string
  projectName: string
  version?: string
  javaVersion?: 17 | 21 | 25
  deploymentTarget?: 'TOMCAT' | 'STANDALONE_ENGINE'
  dependencyUpdater?: 'NONE' | 'DEPENDABOT' | 'RENOVATE'
  dockerCompose?: boolean
  githubActions?: boolean
  /** extra Maven dependencies as groupId:artifactId:version */
  dependencies?: string[]
}

export interface Author {
  name: string
  url?: string
}

export type ExampleKind = 'example' | 'connector' | 'plugin' | 'client-sdk'

export interface Coordinate {
  type: 'maven' | 'npm' | 'pypi' | 'crates' | 'go'
  name: string
  label?: string
  version?: string
}

export interface Technology {
  name: string
  version?: string
}

export interface Example {
  id: string
  title: string
  kind?: ExampleKind
  coordinates?: Coordinate[]
  icon?: string
  path: string
  shortDescription: string
  longDescription?: string
  buildSystem?: 'maven' | 'gradle'
  runtime?: 'spring-boot' | 'quarkus' | 'plain-java' | 'other'
  operatonVersion?: string
  operatonVersions?: string[]
  javaVersion?: string
  complexity?: 'beginner' | 'intermediate' | 'advanced'
  tags?: Tag[]
  integrations?: string[]
  bpmnConcepts?: string[]
  requires?: string
  technologies?: Technology[]
  authors?: Author[]
  license?: string
  documentationUrl?: string
  demoVideoUrl?: string
  screenshots?: string[]
  lastUpdated?: string
  sourceRepo?: string
  sourceRepoSha?: string
  sourceRepoUrl?: string
}

export interface ExampleCounter {
  likes: number
  downloads: number
}

export interface ExampleCounters {
  available: boolean
  refreshedAt?: string
  counters: Record<string, ExampleCounter>
}

export interface Metadata {
  projectTypes: ProjectTypeInfo[]
  buildSystems: BuildSystemInfo[]
  globalOptions: GlobalOptions
  defaultGroupId?: string
  examples?: Example[]
}

export interface ProjectTypeInfo {
  id: string
  displayName: string
  description: string
  detailedDescription?: string
  tags: Tag[]
  personaHint: string
  templateManifest: TemplateManifestEntry[]
}

export interface BuildSystemInfo {
  id: string
  displayName: string
}

export interface GlobalOptions {
  javaVersions: { options: number[]; default: number }
}

export interface TemplateManifestEntry {
  path: string
  condition?: string | null
  templateId: string
  previewContent?: string | null
}

export interface ProblemDetail {
  type: string
  title: string
  status: number
  detail?: string
  instance?: string
}
