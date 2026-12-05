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
