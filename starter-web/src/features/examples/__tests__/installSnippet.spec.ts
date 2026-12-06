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
    expect(installSnippet({ type: 'maven', name: 'io.x:foo' })).toContain('see the extension documentation')
  })

  it('renders shell commands for other ecosystems', () => {
    expect(installSnippet({ type: 'npm', name: '@a/b' })).toBe('npm install @a/b')
    expect(installSnippet({ type: 'pypi', name: 'p', version: '1.2' })).toBe('pip install p==1.2')
    expect(installSnippet({ type: 'crates', name: 'c' })).toBe('cargo add c')
    expect(installSnippet({ type: 'go', name: 'github.com/a/b' })).toBe('go get github.com/a/b')
  })
})
