import { describe, it, expect } from 'vitest'
import { installSnippet } from '../installSnippet'

describe('installSnippet', () => {
  it('renders a maven dependency', () => {
    const s = installSnippet({ type: 'maven', name: 'io.x:foo-connector', version: '1.0.0' })
    expect(s).toContain('<groupId>io.x</groupId>')
    expect(s).toContain('<artifactId>foo-connector</artifactId>')
    expect(s).toContain('<version>1.0.0</version>')
  })

  it('points to the documentation when the version is unknown', () => {
    expect(installSnippet({ type: 'maven', name: 'io.x:foo' })).toContain(
      'see the extension documentation'
    )
  })

  it('renders shell commands for other ecosystems', () => {
    expect(installSnippet({ type: 'npm', name: '@a/b' })).toBe('npm install @a/b')
    expect(installSnippet({ type: 'pypi', name: 'p', version: '1.2' })).toBe('pip install p==1.2')
    expect(installSnippet({ type: 'crates', name: 'c' })).toBe('cargo add c')
    expect(installSnippet({ type: 'go', name: 'github.com/a/b' })).toBe('go get github.com/a/b')
  })
})

describe('gradleSnippet', () => {
  const withVersion = { type: 'maven', name: 'io.x:foo', version: '1.0.0' } as const
  const noVersion = { type: 'maven', name: 'io.x:foo' } as const

  it('renders groovy and kotlin lines', async () => {
    const { gradleSnippet } = await import('../installSnippet')
    expect(gradleSnippet(withVersion, 'groovy')).toBe("implementation 'io.x:foo:1.0.0'")
    expect(gradleSnippet(withVersion, 'kotlin')).toBe('implementation("io.x:foo:1.0.0")')
  })

  it('omits the version and says so in a comment', async () => {
    const { gradleSnippet } = await import('../installSnippet')
    expect(gradleSnippet(noVersion, 'groovy')).toBe(
      "// version not published: see the extension documentation\nimplementation 'io.x:foo'"
    )
    expect(gradleSnippet(noVersion, 'kotlin')).toContain('implementation("io.x:foo")')
  })

  it('rejects non-maven and malformed coordinates', async () => {
    const { gradleSnippet } = await import('../installSnippet')
    expect(() => gradleSnippet({ type: 'npm', name: 'a' }, 'groovy')).toThrow('Not a Maven')
    expect(() => gradleSnippet({ type: 'maven', name: 'nocolon' }, 'kotlin')).toThrow(
      'groupId:artifactId'
    )
  })
})

describe('mavenDependencySnippet', () => {
  it('omits <version> with a comment when unknown', async () => {
    const { mavenDependencySnippet } = await import('../installSnippet')
    const s = mavenDependencySnippet({ type: 'maven', name: 'io.x:foo' })
    expect(s).not.toContain('<version>')
    expect(s).toContain('<!-- version not published')
    expect(mavenDependencySnippet({ type: 'maven', name: 'io.x:foo', version: '2' })).toContain(
      '<version>2</version>'
    )
  })
})
