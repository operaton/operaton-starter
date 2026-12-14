import { describe, it, expect } from 'vitest'
import { buildCliCommand, cliNotices, javaPackage, shellQuote, CliUnsupportedError } from '../cli'
import type { ProjectConfig } from '@/generated/types'

const base: ProjectConfig = {
  projectType: 'PROCESS_ARCHIVE',
  buildSystem: 'MAVEN',
  groupId: 'com.example',
  artifactId: 'my-app',
  projectName: 'My App',
  javaVersion: 17,
  deploymentTarget: 'TOMCAT',
  dockerCompose: false,
  githubActions: false
}

describe('cli helpers', () => {
  it('quotes only when needed', () => {
    expect(shellQuote('com.example')).toBe('com.example')
    expect(shellQuote('My App')).toBe("'My App'")
    expect(shellQuote("it's")).toBe("'it'\\''s'")
    expect(shellQuote('$(rm -rf)')).toBe("'$(rm -rf)'")
  })

  it('builds the command, omitting unset flags', () => {
    const cmd = buildCliCommand(base)
    expect(cmd).toContain("--projectName 'My App'")
    expect(cmd).toContain('--deploymentTarget TOMCAT')
    expect(cmd).not.toContain('--dependencyUpdater')
    expect(cmd).not.toContain('--dockerCompose')
    expect(cmd).toContain('--githubActions false')
    expect(cmd.endsWith('> my-app.zip')).toBe(true)
  })

  it('throws for DMN projects', () => {
    expect(() => buildCliCommand({ ...base, projectType: 'DMN_PROJECT' })).toThrow(
      CliUnsupportedError
    )
  })

  it('derives the java package like ProjectConfig.javaPackage', () => {
    expect(javaPackage('com.example', 'my-process-app')).toBe('com.example.myprocessapp')
  })

  it('cliNotices names the version the CLI cannot set, and a missing updater', () => {
    expect(cliNotices({ ...base, version: '2.0.0', dependencyUpdater: 'RENOVATE' })).toEqual([
      'The CLI has no option for the version; the generated project uses 1.0.0-SNAPSHOT.'
    ])
    expect(
      cliNotices({ ...base, version: '1.0.0-SNAPSHOT', dependencyUpdater: 'RENOVATE' })
    ).toEqual([])
    expect(cliNotices({ ...base, version: undefined, dependencyUpdater: undefined })).toHaveLength(
      1
    )
  })
})
