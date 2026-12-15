import type { ProjectConfig } from '@/generated/types'
import type { TrayDependency } from '@/features/marketplace/useProjectTray'

const SAFE = /^[A-Za-z0-9._/:=@%+-]+$/

/** POSIX single-quote a value unless it is already shell-safe. */
export function shellQuote(value: string): string {
  if (SAFE.test(value)) return value
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** What the generator uses when no version is sent (ProjectConfig.DEFAULT_PROJECT_VERSION); the CLI has no version option. */
export const CLI_DEFAULT_VERSION = '1.0.0-SNAPSHOT'

/**
 * Things the pasted command will not reproduce, as sentences for a visible notice.
 * `extensions` is the resolved project tray: those that are not sent (status other than ok) are
 * absent from the command, so they are named here.
 */
export function cliNotices(config: ProjectConfig, extensions: TrayDependency[] = []): string[] {
  const notices: string[] = []
  const unsent = extensions.filter((e) => e.status !== 'ok')
  if (unsent.length > 0) {
    notices.push(
      `Not in the command (add them to your build by hand): ${unsent.map((e) => e.title).join(', ')}.`
    )
  }
  if (!config.dependencyUpdater) {
    notices.push('The CLI always adds a dependency updater (Renovate unless set).')
  }
  if (config.version && config.version !== CLI_DEFAULT_VERSION) {
    notices.push(
      `The CLI has no option for the version; the generated project uses ${CLI_DEFAULT_VERSION}.`
    )
  }
  return notices
}

export class CliUnsupportedError extends Error {}

/**
 * The `npx operaton-starter` command (starter-cli/src/index.ts) for a config.
 * Throws CliUnsupportedError for project types the CLI rejects.
 */
export function buildCliCommand(config: ProjectConfig): string {
  if (config.projectType === 'DMN_PROJECT') {
    throw new CliUnsupportedError(
      'The CLI does not support DMN projects yet. Use Download ZIP or the share link.'
    )
  }
  const parts = [
    'npx operaton-starter',
    `--groupId ${shellQuote(config.groupId)}`,
    `--artifactId ${shellQuote(config.artifactId)}`,
    `--projectName ${shellQuote(config.projectName)}`,
    `--projectType ${config.projectType}`,
    `--buildSystem ${config.buildSystem}`,
    `--javaVersion ${config.javaVersion}`
  ]
  if (config.deploymentTarget) parts.push(`--deploymentTarget ${config.deploymentTarget}`)
  if (config.dependencyUpdater) parts.push(`--dependencyUpdater ${config.dependencyUpdater}`)
  if (config.dockerCompose) parts.push('--dockerCompose')
  parts.push(`--githubActions ${config.githubActions ? 'true' : 'false'}`)
  for (const dependency of config.dependencies ?? []) {
    parts.push(`--dependencies ${shellQuote(dependency)}`)
  }
  return `${parts.join(' \\\n  ')} \\\n  > ${shellQuote(config.artifactId)}.zip`
}

export function buildSystemLabel(buildSystem: ProjectConfig['buildSystem']): string {
  if (buildSystem === 'MAVEN') return 'Maven'
  if (buildSystem === 'GRADLE_GROOVY') return 'Gradle · Groovy'
  return 'Gradle · Kotlin'
}

/** Same rule as ProjectConfig.javaPackage() in starter-templates. */
export function javaPackage(groupId: string, artifactId: string): string {
  return `${groupId}.${artifactId.replace(/-/g, '')}`
}
