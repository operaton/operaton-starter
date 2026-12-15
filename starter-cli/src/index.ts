#!/usr/bin/env node
/**
 * operaton-starter CLI
 *
 * Generates an Operaton BPM project archive via the REST API.
 * Usage: npx operaton-starter [flags]
 *
 * Modes:
 *   TTY stdout  → saves {artifactId}.zip to current directory
 *   Pipe stdout → writes raw ZIP bytes to stdout (all status to stderr)
 *   --output    → extracts ZIP into specified directory
 *   --extract   → extracts ZIP into ./{artifactId}/ directory
 */
import { Command } from 'commander'
import AdmZip from 'adm-zip'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { generateProject } from './generated/api.js'
import type { ProjectConfig } from './generated/types.js'

const BASE_URL = process.env.OPERATON_STARTER_URL ?? 'https://start.operaton.org'

function stderr(msg: string): void {
  process.stderr.write(msg + '\n')
}

function fatal(msg: string): never {
  stderr(`error: ${msg}`)
  process.exit(1)
}

async function main(): Promise<void> {
  const program = new Command()
    .name('operaton-starter')
    .description('Generate an Operaton BPM project archive')
    .requiredOption('--groupId <id>', 'Maven Group ID (e.g. com.example)')
    .requiredOption('--artifactId <id>', 'Maven Artifact ID (e.g. my-process)')
    .requiredOption('--projectName <name>', 'Human-readable project name')
    .requiredOption(
      '--projectType <type>',
      'Project type: PROCESS_APPLICATION | PROCESS_ARCHIVE | DMN_PROJECT',
      'PROCESS_APPLICATION'
    )
    .requiredOption(
      '--buildSystem <system>',
      'Build system: MAVEN | GRADLE_GROOVY | GRADLE_KOTLIN',
      'MAVEN'
    )
    .option('--javaVersion <version>', 'Java version: 17 | 21 | 25', '21')
    .option('--deploymentTarget <target>', 'Deployment target: TOMCAT | STANDALONE_ENGINE')
    .option('--dependencyUpdater <updater>', 'Dependency updater: DEPENDABOT | RENOVATE', 'RENOVATE')
    .option('--dockerCompose', 'Include Docker Compose file', false)
    .option('--githubActions <enabled>', 'Include GitHub Actions CI skeleton: true | false', 'true')
    .option(
      '--dependencies <groupId:artifactId:version>',
      'Extra Maven dependency, e.g. an Operaton connector (repeatable)',
      (value: string, previous: string[]) => [...previous, value],
      [] as string[]
    )
    .option('--output <dir>', 'Extract ZIP into this directory (created if absent)')
    .option('--extract', 'Extract ZIP into ./{artifactId}/ in the current directory')

  program.parse(process.argv)
  const opts = program.opts<{
    groupId: string
    artifactId: string
    projectName: string
    projectType: string
    buildSystem: string
    javaVersion: string
    deploymentTarget?: string
    dependencyUpdater: string
    dockerCompose: boolean
    githubActions: string
    dependencies: string[]
    output?: string
    extract?: boolean
  }>()

  // Validate enum values
  // Same rules as the server (openapi.yaml): these values are rendered verbatim into build files.
  const GROUP_ID_RE = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)*$/
  const ARTIFACT_ID_RE = /^[a-zA-Z][a-zA-Z0-9-]*$/
  const PROJECT_NAME_RE = /^[A-Za-z0-9]([A-Za-z0-9 _.-]*[A-Za-z0-9_-])?$/
  const MAX_LENGTH = 100
  if (opts.groupId.length > MAX_LENGTH || !GROUP_ID_RE.test(opts.groupId)) {
    fatal(
      `--groupId must be dot-separated Java identifiers (letters, digits, '_'), at most ${MAX_LENGTH} characters`
    )
  }
  // Java reserved keywords and literals (JLS 3.9) cannot be package segments.
  const JAVA_RESERVED = new Set(
    (
      'abstract assert boolean break byte case catch char class const continue default do double else enum ' +
      'extends final finally float for goto if implements import instanceof int interface long native new ' +
      'package private protected public return short static strictfp super switch synchronized this throw ' +
      'throws transient try void volatile while true false null _'
    ).split(' ')
  )
  const reservedSegment = opts.groupId.split('.').find((segment) => JAVA_RESERVED.has(segment))
  if (reservedSegment !== undefined) {
    fatal(`--groupId must not contain the Java keyword '${reservedSegment}' as a segment`)
  }
  if (JAVA_RESERVED.has(opts.artifactId.replace(/-/g, ''))) {
    fatal('--artifactId must not be a Java keyword (it becomes part of the Java package)')
  }
  if (opts.artifactId.length > MAX_LENGTH || !ARTIFACT_ID_RE.test(opts.artifactId)) {
    fatal(
      `--artifactId may contain letters, digits and '-', must start with a letter, at most ${MAX_LENGTH} characters`
    )
  }
  if (opts.projectName.length > MAX_LENGTH || !PROJECT_NAME_RE.test(opts.projectName)) {
    fatal(
      `--projectName may contain letters, digits, spaces, '.', '_' and '-', must start and end with a letter or digit, at most ${MAX_LENGTH} characters`
    )
  }

  const validProjectTypes = ['PROCESS_APPLICATION', 'PROCESS_ARCHIVE', 'DMN_PROJECT']
  const validBuildSystems = ['MAVEN', 'GRADLE_GROOVY', 'GRADLE_KOTLIN']
  const validDeploymentTargets = ['TOMCAT', 'STANDALONE_ENGINE']
  const validUpdaters = ['DEPENDABOT', 'RENOVATE']

  if (!validProjectTypes.includes(opts.projectType)) {
    fatal(`--projectType must be one of: ${validProjectTypes.join(', ')}`)
  }
  if (!validBuildSystems.includes(opts.buildSystem)) {
    fatal(`--buildSystem must be one of: ${validBuildSystems.join(', ')}`)
  }
  if (opts.deploymentTarget && !validDeploymentTargets.includes(opts.deploymentTarget)) {
    fatal(`--deploymentTarget must be one of: ${validDeploymentTargets.join(', ')}`)
  }
  if (!validUpdaters.includes(opts.dependencyUpdater)) {
    fatal(`--dependencyUpdater must be one of: ${validUpdaters.join(', ')}`)
  }
  if (!['true', 'false'].includes(opts.githubActions)) {
    fatal('--githubActions must be true or false')
  }
  // same pattern as ProjectConfig.dependencies in openapi.yaml; the server validates again
  const DEPENDENCY_RE = /^[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+$/
  for (const dependency of opts.dependencies) {
    if (!DEPENDENCY_RE.test(dependency)) {
      fatal(`--dependencies must be groupId:artifactId:version, got: ${dependency}`)
    }
  }

  const config: ProjectConfig = {
    projectType: opts.projectType as ProjectConfig['projectType'],
    buildSystem: opts.buildSystem as ProjectConfig['buildSystem'],
    groupId: opts.groupId,
    artifactId: opts.artifactId,
    projectName: opts.projectName,
    javaVersion: parseInt(opts.javaVersion, 10),
    deploymentTarget: opts.deploymentTarget as ProjectConfig['deploymentTarget'],
    dependencyUpdater: opts.dependencyUpdater as ProjectConfig['dependencyUpdater'],
    dockerCompose: opts.dockerCompose,
    githubActions: opts.githubActions === 'true',
    ...(opts.dependencies.length > 0 ? { dependencies: opts.dependencies } : {})
  }

  const isPiped = !process.stdout.isTTY

  if (!isPiped) {
    stderr(`Generating ${opts.artifactId} from ${BASE_URL}…`)
  }

  let zipBytes: ArrayBuffer
  try {
    zipBytes = await generateProject(BASE_URL, config)
  } catch (e) {
    fatal(e instanceof Error ? e.message : String(e))
  }

  const buf = Buffer.from(zipBytes)

  if (opts.output) {
    mkdirSync(opts.output, { recursive: true })
    new AdmZip(buf).extractAllTo(opts.output, true)
    const msg = `Extracted to ${opts.output}`
    isPiped ? stderr(msg) : process.stdout.write(msg + '\n')
  } else if (opts.extract) {
    const outDir = join(process.cwd(), opts.artifactId)
    mkdirSync(outDir, { recursive: true })
    new AdmZip(buf).extractAllTo(outDir, true)
    const msg = `Extracted to ${outDir}`
    isPiped ? stderr(msg) : process.stdout.write(msg + '\n')
  } else if (isPiped) {
    process.stdout.write(buf)
  } else {
    const filename = `${opts.artifactId}.zip`
    writeFileSync(filename, buf)
    process.stdout.write(`Downloaded ${filename}\n`)
  }
}

main().catch((e) => {
  process.stderr.write(`Fatal error: ${e instanceof Error ? e.message : String(e)}\n`)
  process.exit(1)
})
