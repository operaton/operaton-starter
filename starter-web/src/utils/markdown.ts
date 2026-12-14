import { marked } from 'marked'
import DOMPurify from 'dompurify'

/**
 * Markdown from a catalog manifest to safe HTML. Manifests come from configured GitHub
 * repositories but are still third-party content: the HTML is sanitized before v-html.
 */
export function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false })
  return DOMPurify.sanitize(html)
}
