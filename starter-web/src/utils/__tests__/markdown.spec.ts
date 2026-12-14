import { describe, it, expect } from 'vitest'
import { renderMarkdown } from '../markdown'

describe('renderMarkdown', () => {
  it('renders markdown', () => {
    const html = renderMarkdown('# Title\n\n**bold** and [a link](https://example.org)')
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('href="https://example.org"')
  })

  it('strips script tags, event handlers and javascript: links', () => {
    const html = renderMarkdown(
      'hello <script>alert(1)</script> <img src=x onerror="alert(2)"> [x](javascript:alert(3))'
    )
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('hello')
  })

  it('removes iframes and event handler attributes', () => {
    const html = renderMarkdown(
      '<iframe src="https://evil.example"></iframe><p onclick="x()">t</p>'
    )
    expect(html).not.toContain('<iframe')
    expect(html).not.toContain('onclick')
    expect(html).toContain('<p>t</p>')
  })
})
