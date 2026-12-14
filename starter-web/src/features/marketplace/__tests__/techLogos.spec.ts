import { describe, it, expect } from 'vitest'
import * as simpleIcons from 'simple-icons'
import type { Example } from '@/generated/types'
import {
  techLogoKeys,
  rawIconForKey,
  logoForKey,
  logoForEntry,
  techStrip,
  luminance,
  isVeryDark
} from '../techLogos'

const base: Example = { id: 'x', title: 'X', path: 'x', shortDescription: 's' }
const ex = (over: Partial<Example>): Example => ({ ...base, ...over })
const realIcons = new Set(Object.values(simpleIcons))

describe('techLogos table', () => {
  it('covers the planned catalog keys', () => {
    expect(techLogoKeys.length).toBeGreaterThanOrEqual(50)
  })

  it.each(techLogoKeys)('%s resolves to a real simple-icons icon', (key) => {
    const raw = rawIconForKey(key)
    expect(raw).toBeDefined()
    expect(realIcons.has(raw!)).toBe(true)
    expect(raw!.path.length).toBeGreaterThan(10)
    expect(raw!.hex).toMatch(/^[0-9A-Fa-f]{6}$/)
    expect(logoForKey(key)).toMatchObject({ slug: raw!.slug, title: raw!.title, hex: raw!.hex })
  })

  it('maps the documented examples', () => {
    expect(logoForKey('history-kafka')?.slug).toBe('apachekafka')
    expect(logoForKey('aws-lambda')?.slug).toBe('awslambda')
    expect(logoForKey('gcp-pubsub')?.slug).toBe('googlepubsub')
    expect(logoForKey('micrometer-metrics')?.slug).toBe('prometheus')
    expect(logoForKey('plain-java')?.slug).toBe('openjdk')
  })

  it('returns undefined for unknown keys and keys without a fitting icon', () => {
    for (const k of ['nope', '', 'ldap', 'mail', 'dmn', 'azure-blob', 'toString', '__proto__']) {
      expect(logoForKey(k)).toBeUndefined()
    }
  })
})

describe('dark flag', () => {
  it('flags very dark and very light brand colors', () => {
    expect(logoForKey('plain-java')?.dark).toBe(true) // 000000
    expect(logoForKey('kafka')?.dark).toBe(true) // 231F20
    expect(logoForKey('js')?.dark).toBe(true) // light yellow, low contrast on the light tile
    expect(logoForKey('postgres')?.dark).toBe(false)
  })

  it('computes luminance', () => {
    expect(luminance('000000')).toBe(0)
    expect(luminance('FFFFFF')).toBeCloseTo(1, 5)
    expect(isVeryDark('0B1533')).toBe(true)
    expect(isVeryDark('4169E1')).toBe(false)
    expect(() => luminance('xyz')).toThrow()
  })
})

describe('logoForEntry', () => {
  it('prefers the id over integrations, coordinates and runtime', () => {
    const e = ex({
      id: 'kafka',
      integrations: ['redis'],
      coordinates: [{ type: 'maven', name: 'g:mongodb-thing' }],
      runtime: 'quarkus'
    })
    expect(logoForEntry(e)?.slug).toBe('apachekafka')
  })

  it('uses id tokens when the whole id is unknown', () => {
    expect(logoForEntry(ex({ id: 'order-kafka-demo', integrations: ['redis'] }))?.slug).toBe(
      'apachekafka'
    )
  })

  it('falls back to integrations, then coordinate artifacts', () => {
    expect(
      logoForEntry(ex({ id: 'demo', kind: 'plugin', integrations: ['rest', 'keycloak'] }))?.slug
    ).toBe('keycloak')
    expect(
      logoForEntry(
        ex({
          id: 'demo',
          coordinates: [{ type: 'maven', name: 'io.x:pulsar-connector', version: '1' }]
        })
      )?.slug
    ).toBe('apachepulsar')
    expect(
      logoForEntry(ex({ id: 'demo', coordinates: [{ type: 'go', name: 'github.com/a/redis' }] }))
        ?.slug
    ).toBe('redis')
  })

  it('never uses the runtime or build system as the entry logo', () => {
    expect(
      logoForEntry(ex({ id: 'sms', runtime: 'spring-boot', buildSystem: 'maven' }))
    ).toBeUndefined()
    expect(logoForEntry(ex({ id: 'a2a', runtime: 'quarkus' }))).toBeUndefined()
  })

  it('returns undefined when nothing matches', () => {
    expect(logoForEntry(ex({ id: 'pdf', integrations: ['rest'] }))).toBeUndefined()
  })
})

describe('techStrip', () => {
  it('orders runtime, build system, integrations', () => {
    const s = techStrip(
      ex({ runtime: 'spring-boot', buildSystem: 'maven', integrations: ['postgres'] })
    )
    expect(s.map((i) => i.slug)).toEqual(['springboot', 'apachemaven', 'postgresql'])
  })

  it('deduplicates by icon and skips unknown values', () => {
    const s = techStrip(
      ex({ runtime: 'quarkus', integrations: ['quarkus-arc', 'rest', 'postgres', 'postgresql'] })
    )
    expect(s.map((i) => i.slug)).toEqual(['quarkus', 'postgresql'])
  })

  it('limits to four', () => {
    const s = techStrip(
      ex({
        runtime: 'spring-boot',
        buildSystem: 'gradle-kotlin',
        integrations: ['kafka', 'postgres', 'keycloak', 'ollama']
      })
    )
    expect(s).toHaveLength(4)
    expect(s.map((i) => i.slug)).toEqual(['springboot', 'gradle', 'apachekafka', 'postgresql'])
  })

  it('is empty when nothing is known', () => {
    expect(techStrip(ex({}))).toEqual([])
  })
})

describe('logoForEntry packaging tokens and example integrations', () => {
  it('does not resolve a connector to Spring Boot via its spring-boot-starter artifact', () => {
    const entry = {
      id: 'sms',
      title: 'SMS connector',
      path: 'connectors/sms',
      shortDescription: 'x',
      kind: 'connector',
      coordinates: [
        { type: 'maven', name: 'io.github.kthoms.operaton.connector.sms:sms-connector' },
        {
          type: 'maven',
          name: 'io.github.kthoms.operaton.connector.sms:sms-connector-spring-boot-starter'
        }
      ]
    } as Example
    expect(logoForEntry(entry)).toBeUndefined()
  })

  it('still resolves the technology from a starter artifact name', () => {
    const entry = {
      id: 'events',
      title: 'Events',
      path: 'connectors/events',
      shortDescription: 'x',
      kind: 'connector',
      coordinates: [{ type: 'maven', name: 'org.example:kafka-connector-spring-boot-starter' }]
    } as Example
    expect(logoForEntry(entry)?.slug).toBe('apachekafka')
  })

  it('examples do not take their logo from infrastructure integrations', () => {
    const example = {
      id: 'incident-management',
      title: 'Incident Management',
      path: 'examples/incident-management',
      shortDescription: 'x',
      kind: 'example',
      integrations: ['postgres', 'rest']
    } as Example
    expect(logoForEntry(example)).toBeUndefined()
    expect(logoForEntry({ ...example, kind: 'connector' } as Example)?.slug).toBe('postgresql')
  })
})
