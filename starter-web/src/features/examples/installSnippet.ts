import type { Coordinate } from '@/generated/types'

/** Renders the install snippet for one coordinate (Maven dependency or shell command). */
export function installSnippet(c: Coordinate): string {
  switch (c.type) {
    case 'maven': {
      const [groupId, artifactId] = c.name.split(':')
      const version = c.version ?? '<!-- see the extension documentation -->'
      return `<dependency>\n  <groupId>${groupId}</groupId>\n  <artifactId>${artifactId}</artifactId>\n  <version>${version}</version>\n</dependency>`
    }
    case 'npm':
      return `npm install ${c.name}${c.version ? `@${c.version}` : ''}`
    case 'pypi':
      return `pip install ${c.name}${c.version ? `==${c.version}` : ''}`
    case 'crates':
      return `cargo add ${c.name}${c.version ? `@${c.version}` : ''}`
    case 'go':
      return `go get ${c.name}${c.version ? `@${c.version}` : ''}`
  }
}

export type GradleDsl = 'groovy' | 'kotlin'

const NO_VERSION_NOTE = 'version not published: see the extension documentation'

function splitMaven(c: Coordinate): [string, string] {
  if (c.type !== 'maven') {
    throw new Error(`Not a Maven coordinate: ${c.type} ${c.name}`)
  }
  const [groupId, artifactId] = c.name.split(':')
  if (!groupId || !artifactId) {
    throw new Error(`Maven coordinate must be groupId:artifactId, got "${c.name}"`)
  }
  return [groupId, artifactId]
}

/**
 * Gradle dependency line for a Maven coordinate: `implementation 'g:a:v'` (groovy) or
 * `implementation("g:a:v")` (kotlin). Without a version the version part is omitted and a
 * comment line above says so.
 */
export function gradleSnippet(c: Coordinate, dsl: GradleDsl): string {
  const [groupId, artifactId] = splitMaven(c)
  const gav = c.version ? `${groupId}:${artifactId}:${c.version}` : `${groupId}:${artifactId}`
  const line = dsl === 'groovy' ? `implementation '${gav}'` : `implementation("${gav}")`
  return c.version ? line : `// ${NO_VERSION_NOTE}\n${line}`
}

/**
 * Maven dependency block for a Maven coordinate, omitting `<version>` (with a comment) when unknown.
 * Unlike installSnippet, the result is valid to paste: it has no placeholder inside <version>.
 */
export function mavenDependencySnippet(c: Coordinate): string {
  const [groupId, artifactId] = splitMaven(c)
  const dep = [
    '<dependency>',
    `  <groupId>${groupId}</groupId>`,
    `  <artifactId>${artifactId}</artifactId>`,
    ...(c.version ? [`  <version>${c.version}</version>`] : []),
    '</dependency>'
  ].join('\n')
  return c.version ? dep : `<!-- ${NO_VERSION_NOTE} -->\n${dep}`
}
