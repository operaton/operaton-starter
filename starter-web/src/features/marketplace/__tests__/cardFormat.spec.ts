import { describe, it, expect, vi, afterEach } from 'vitest'
import type { Example } from '@/generated/types'
import {
  safeHttpUrl,
  iconImageUrl,
  formatUpdated,
  initialsOf,
  isEmojiIcon,
  kindOf,
  kindStyle,
  monogramFor,
  rawFileUrl,
  repoParts
} from '../cardFormat'

const base: Example = { id: 'a', title: 'A', path: 'a', shortDescription: 's' }

describe('cardFormat', () => {
  afterEach(() => vi.restoreAllMocks())

  it('defaults a missing kind to example and styles every kind', () => {
    expect(kindOf(base)).toBe('example')
    expect(kindOf({ ...base, kind: 'plugin' })).toBe('plugin')
    for (const k of ['example', 'connector', 'plugin', 'client-sdk'] as const) {
      expect(kindStyle(k).label.length).toBeGreaterThan(0)
      expect(kindStyle(k).classes).toContain(`kind-${k}-bg`)
    }
  })

  describe('monogramFor', () => {
    it.each([
      ['PDF connector', 'PDF'],
      ['Go External Task Client', 'GET'],
      ['Kafka', 'KA'],
      ['a', 'A'],
      ['  --Kafka Bridge!! ', 'KB'],
      ['Über Cloud', 'ÜC']
    ])('%s -> %s', (title, expected) => expect(monogramFor(title)).toBe(expected))

    it('throws on an empty or symbol-only title', () => {
      expect(() => monogramFor('')).toThrow(/empty title/)
      expect(() => monogramFor('  -- ')).toThrow(/empty title/)
    })
  })

  describe('initialsOf', () => {
    it.each([
      ['Karsten Thoms', 'KT'],
      ['Ada Augusta King', 'AK'],
      ['operaton', 'OP'],
      ['x', 'X']
    ])('%s -> %s', (name, expected) => expect(initialsOf(name)).toBe(expected))

    it('throws on an empty name', () => {
      expect(() => initialsOf('')).toThrow(/empty name/)
    })
  })

  describe('formatUpdated', () => {
    it('formats an ISO date and ignores a time part', () => {
      expect(formatUpdated('2026-06-10')).toBe('10 Jun 2026')
      expect(formatUpdated('2026-01-05T12:00:00Z')).toBe('5 Jan 2026')
      expect(formatUpdated('2026-12-31')).toBe('31 Dec 2026')
    })

    it.each(['yesterday', '2026-13-01', '2026-00-10', ''])(
      'shows %j as given and warns',
      (input) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        expect(formatUpdated(input)).toBe(input)
        expect(warn).toHaveBeenCalledTimes(1)
      }
    )
  })

  describe('repoParts / rawFileUrl', () => {
    it('falls back to sourceRepo', () => {
      expect(repoParts({ ...base, sourceRepo: 'x/y' })).toEqual(['x', 'y'])
    })
    it.each([undefined, '', 'noslash', '/repo', 'owner/'])('is null for sourceRepo %j', (s) => {
      expect(repoParts({ ...base, sourceRepo: s })).toBeNull()
    })
    it('builds a raw URL only with repo and pinned SHA', () => {
      const e = { ...base, sourceRepo: 'x/y', sourceRepoSha: 'abc123' }
      expect(rawFileUrl(e, 'README.md')).toBe(
        'https://raw.githubusercontent.com/x/y/abc123/README.md'
      )
      expect(rawFileUrl({ ...e, sourceRepoSha: undefined }, 'README.md')).toBeNull()
      expect(rawFileUrl({ ...e, sourceRepo: undefined }, 'README.md')).toBeNull()
    })
  })

  describe('isEmojiIcon', () => {
    it('accepts emoji and rejects paths, text, empty and overlong values', () => {
      expect(isEmojiIcon('🚀')).toBe(true)
      expect(isEmojiIcon('👨‍👩‍👧')).toBe(true)
      expect(isEmojiIcon(undefined)).toBe(false)
      expect(isEmojiIcon('')).toBe(false)
      expect(isEmojiIcon('icon.png')).toBe(false)
      expect(isEmojiIcon('assets/🚀')).toBe(false)
      expect(isEmojiIcon('kafka')).toBe(false)
      expect(isEmojiIcon('🚀'.repeat(10))).toBe(false)
    })
  })
})

describe('safeHttpUrl', () => {
  it('keeps http and https URLs', () => {
    expect(safeHttpUrl('https://docs.example.org/a?b=1')).toBe('https://docs.example.org/a?b=1')
    expect(safeHttpUrl('http://example.org')).toBe('http://example.org/')
  })

  it('drops javascript:, data:, relative and garbage URLs and absent values', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,x',
      'ftp://x.org',
      '/relative',
      'not a url',
      '',
      undefined,
      null
    ]) {
      expect(safeHttpUrl(bad)).toBeNull()
    }
  })
})

describe('iconImageUrl', () => {
  const base = {
    id: 'x',
    title: 'X',
    path: 'x',
    shortDescription: 's',
    sourceRepo: 'o/r',
    sourceRepoSha: 'abc'
  }
  it('builds the raw URL for repo-path icons only', () => {
    expect(iconImageUrl({ ...base, icon: '/icons/a.svg' })).toBe(
      'https://raw.githubusercontent.com/o/r/abc/icons/a.svg'
    )
    expect(iconImageUrl({ ...base, icon: 'icons/a.svg' })).toBe(
      'https://raw.githubusercontent.com/o/r/abc/icons/a.svg'
    )
    expect(iconImageUrl({ ...base, icon: '🔌' })).toBeNull()
    expect(iconImageUrl(base)).toBeNull()
    expect(iconImageUrl({ ...base, icon: 'a/b.svg', sourceRepoSha: undefined })).toBeNull()
  })
})
