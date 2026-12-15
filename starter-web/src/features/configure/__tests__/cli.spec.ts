import { describe, it, expect } from 'vitest'
import type { TrayDependency } from '@/features/marketplace/useProjectTray'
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

  it('adds one --dependencies per generated extension', () => {
    expect(buildCliCommand(base)).not.toContain('--dependencies ')
    const cmd = buildCliCommand({ ...base, dependencies: ['io.g:a:1.0', 'io.g:b:2.0-x'] })
    expect(cmd).toContain('--dependencies io.g:a:1.0 \\\n  --dependencies io.g:b:2.0-x')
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

  it('cliNotices names the tray extensions that are not sent', () => {
    const config = { ...base, version: '1.0.0-SNAPSHOT', dependencyUpdater: 'RENOVATE' as const }
    const ext = (title: string, status: TrayDependency['status']): TrayDependency => ({
      key: `o/r/${title}`,
      title,
      status
    })
    expect(cliNotices(config, [ext('Sent', 'ok')])).toEqual([])
    expect(
      cliNotices(config, [
        ext('Sent', 'ok'),
        ext('No version', 'no-version'),
        ext('Gone', 'missing')
      ])
    ).toEqual(['Not in the command (add them to your build by hand): No version, Gone.'])
  })
})
