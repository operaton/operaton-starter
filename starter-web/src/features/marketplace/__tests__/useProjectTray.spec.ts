import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Example } from '@/generated/types'

const kafka: Example = {
  id: 'kafka',
  title: 'Kafka',
  path: 'kafka',
  shortDescription: 's',
  sourceRepo: 'operaton/ext',
  coordinates: [{ type: 'maven', name: 'io.x:kafka-connector', version: '1.2.0' }]
}
const s3: Example = {
  id: 's3',
  title: 'S3',
  path: 's3',
  shortDescription: 's',
  sourceRepo: 'operaton/ext',
  coordinates: [
    { type: 'maven', name: 'io.x:s3-connector' },
    { type: 'npm', name: 'ignored' }
  ]
}

async function load() {
  vi.resetModules()
  return import('../useProjectTray')
}

describe('useProjectTray', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('builds items with key, maven coordinates only and logo slug', async () => {
    const { trayItemFor } = await load()
    expect(trayItemFor(s3)).toEqual({
      key: 'operaton/ext/s3',
      title: 'S3',
      coordinates: [{ type: 'maven', name: 'io.x:s3-connector' }],
      logoSlug: 'amazons3'
    })
    expect(
      trayItemFor({ ...s3, id: 'pdf', coordinates: [{ type: 'maven', name: 'io.x:pdf-gen' }] })
        .logoSlug
    ).toBeUndefined()
  })

  it('throws for entries without sourceRepo and items without coordinates', async () => {
    const { trayItemFor, useProjectTray } = await load()
    expect(() => trayItemFor({ ...kafka, sourceRepo: undefined })).toThrow('no sourceRepo')
    expect(() => useProjectTray().add({ key: 'a/b/c', title: 'c', coordinates: [] })).toThrow(
      'no Maven coordinates'
    )
  })

  it('adds, removes, has, clear and dedups', async () => {
    const { useProjectTray, trayItemFor } = await load()
    const tray = useProjectTray()
    tray.add(trayItemFor(kafka))
    tray.add(trayItemFor(kafka))
    tray.add(trayItemFor(s3))
    expect(tray.count.value).toBe(2)
    expect(tray.has('operaton/ext/kafka')).toBe(true)
    tray.remove('operaton/ext/kafka')
    expect(tray.has('operaton/ext/kafka')).toBe(false)
    tray.clear()
    expect(tray.count.value).toBe(0)
  })

  it('shares state between callers and persists to localStorage', async () => {
    const mod = await load()
    mod.useProjectTray().add(mod.trayItemFor(kafka))
    expect(mod.useProjectTray().has('operaton/ext/kafka')).toBe(true)
    expect(JSON.parse(localStorage.getItem('operaton-starter.tray')!)).toHaveLength(1)
    const again = await load()
    expect(again.useProjectTray().has('operaton/ext/kafka')).toBe(true)
  })

  it('warns and starts empty for corrupt or invalid storage', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem('operaton-starter.tray', '{bad')
    expect((await load()).useProjectTray().count.value).toBe(0)
    localStorage.setItem('operaton-starter.tray', '{"a":1}')
    expect((await load()).useProjectTray().count.value).toBe(0)
    localStorage.setItem(
      'operaton-starter.tray',
      JSON.stringify([{ key: 1 }, { key: 'k', title: 't', coordinates: [] }])
    )
    expect((await load()).useProjectTray().count.value).toBe(1)
    expect(warn).toHaveBeenCalledTimes(3)
  })

  it('keeps a stored item that contains JSON nulls (stored by earlier versions)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem(
      'operaton-starter.tray',
      JSON.stringify([
        {
          key: 'operaton/ext/kafka',
          title: 'Kafka',
          coordinates: [
            { type: 'maven', name: 'io.x:kafka-connector', label: null, version: '1.2.0' }
          ],
          logoSlug: null
        }
      ])
    )
    const tray = (await load()).useProjectTray()
    expect(tray.count.value).toBe(1)
    expect(tray.items.value[0]!.coordinates[0]).toEqual({
      type: 'maven',
      name: 'io.x:kafka-connector',
      version: '1.2.0'
    })
    expect(warn).not.toHaveBeenCalled()
  })

  it('keeps working in memory when localStorage writes fail', async () => {
    const mod = await load()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const tray = mod.useProjectTray()
    tray.add(mod.trayItemFor(kafka))
    expect(tray.has('operaton/ext/kafka')).toBe(true)
    expect(warn).toHaveBeenCalled()
  })

  it('combines snippets for every build system', async () => {
    const { useProjectTray, trayItemFor } = await load()
    const tray = useProjectTray()
    expect(tray.snippetsFor('maven', [kafka, s3])).toBe('')
    tray.add(trayItemFor(kafka))
    tray.add(trayItemFor(s3))
    const maven = tray.snippetsFor('maven', [kafka, s3])
    expect(maven).toContain('<artifactId>kafka-connector</artifactId>')
    expect(maven).toContain('<version>1.2.0</version>')
    expect(maven).toContain('<artifactId>s3-connector</artifactId>')
    expect(maven).toContain('<!-- version not published')
    expect(tray.snippetsFor('gradle-groovy', [kafka, s3])).toBe(
      "implementation 'io.x:kafka-connector:1.2.0'\n// version not published: see the extension documentation\nimplementation 'io.x:s3-connector'"
    )
    expect(tray.snippetsFor('gradle-kotlin', [kafka, s3])).toBe(
      'implementation("io.x:kafka-connector:1.2.0")\n// version not published: see the extension documentation\nimplementation("io.x:s3-connector")'
    )
  })

  it('resolves coordinates, title and logo from the CURRENT catalog, not the stored snapshot', async () => {
    const { useProjectTray, trayItemFor, resolveTrayItems } = await load()
    const tray = useProjectTray()
    tray.add(trayItemFor(kafka))
    const updated: Example = {
      ...kafka,
      title: 'Kafka 2',
      coordinates: [{ type: 'maven', name: 'io.x:kafka-connector', version: '9.9.9' }]
    }
    const [r] = resolveTrayItems(tray.items.value, [updated])
    expect(r).toMatchObject({
      key: 'operaton/ext/kafka',
      title: 'Kafka 2',
      status: 'ok',
      logoSlug: 'apachekafka'
    })
    expect(r!.coordinates[0]!.version).toBe('9.9.9')
    const gradle = tray.snippetsFor('gradle-groovy', [updated])
    expect(gradle).toBe("implementation 'io.x:kafka-connector:9.9.9'")
    expect(gradle).not.toContain('1.2.0')
  })

  it('shows removed entries with the stored title and excludes them from snippets', async () => {
    const { useProjectTray, trayItemFor, resolveTrayItems } = await load()
    const tray = useProjectTray()
    tray.add(trayItemFor(kafka))
    tray.add(trayItemFor(s3))
    const resolved = resolveTrayItems(tray.items.value, [s3])
    expect(resolved.map((r) => [r.title, r.status])).toEqual([
      ['Kafka', 'missing'],
      ['S3', 'ok']
    ])
    expect(resolved[0]!.coordinates).toEqual([])
    expect(tray.snippetsFor('maven', [s3])).not.toContain('kafka-connector')
    expect(tray.snippetsFor('maven', [s3])).toContain('s3-connector')
  })

  it('flags entries that lost their Maven coordinate, and an unknown catalog', async () => {
    const { useProjectTray, trayItemFor, resolveTrayItems } = await load()
    const tray = useProjectTray()
    tray.add(trayItemFor(kafka))
    expect(resolveTrayItems(tray.items.value, [{ ...kafka, coordinates: [] }])[0]!.status).toBe(
      'no-maven'
    )
    expect(resolveTrayItems(tray.items.value, null)[0]!.status).toBe('unresolved')
    expect(tray.snippetsFor('maven', null)).toBe('')
  })

  it('replaceWith sets exactly the given keys, keeping unknown ones visible', async () => {
    const { useProjectTray, trayItemFor, resolveTrayItems } = await load()
    const tray = useProjectTray()
    tray.add(trayItemFor(kafka))
    tray.replaceWith(['operaton/ext/s3', 'operaton/ext/kafka', 'gone/x/y', 'operaton/ext/s3'], [s3])
    expect(tray.items.value.map((i) => [i.key, i.title])).toEqual([
      ['operaton/ext/s3', 'S3'],
      ['operaton/ext/kafka', 'Kafka'], // not in this catalog: the stored snapshot stays
      ['gone/x/y', 'gone/x/y']
    ])
    expect(resolveTrayItems(tray.items.value, [s3]).map((r) => r.status)).toEqual([
      'ok',
      'missing',
      'missing'
    ])
    expect(JSON.parse(localStorage.getItem('operaton-starter.tray')!)).toHaveLength(3)
  })
})

const plain = { type: 'maven' as const, name: 'io.g:amqp-connector', version: '0.1.0' }
const starter = {
  type: 'maven' as const,
  name: 'io.g:amqp-connector-spring-boot-starter',
  version: '0.1.0'
}
const labelledStarter = {
  type: 'maven' as const,
  name: 'io.g:amqp-boot',
  label: 'Spring Boot starter',
  version: '0.1.0'
}
const entry = (coordinates: Example['coordinates']): Example => ({
  id: 'e',
  title: 'E',
  path: 'e',
  shortDescription: 's',
  sourceRepo: 'o/r',
  coordinates
})

describe('dependencyFor', () => {
  type PT = 'PROCESS_APPLICATION' | 'PROCESS_ARCHIVE' | 'DMN_PROJECT'
  const cases: [string, Example['coordinates'], PT, string, string | null][] = [
    // name, coordinates, project type, expected status, expected GAV
    [
      'starter for a process application',
      [plain, starter],
      'PROCESS_APPLICATION',
      'ok',
      'io.g:amqp-connector-spring-boot-starter:0.1.0'
    ],
    [
      'starter for a DMN project',
      [starter, plain],
      'DMN_PROJECT',
      'ok',
      'io.g:amqp-connector-spring-boot-starter:0.1.0'
    ],
    [
      'starter found by its label',
      [plain, labelledStarter],
      'PROCESS_APPLICATION',
      'ok',
      'io.g:amqp-boot:0.1.0'
    ],
    [
      'plain for a process archive',
      [starter, plain],
      'PROCESS_ARCHIVE',
      'ok',
      'io.g:amqp-connector:0.1.0'
    ],
    [
      'plain for Spring Boot when there is no starter',
      [plain],
      'PROCESS_APPLICATION',
      'ok',
      'io.g:amqp-connector:0.1.0'
    ],
    [
      'labelled starter is not plain for an archive',
      [labelledStarter, plain],
      'PROCESS_ARCHIVE',
      'ok',
      'io.g:amqp-connector:0.1.0'
    ],
    [
      'a label that only mentions Spring Boot is not a starter',
      [{ ...plain, label: 'Works with Spring Boot 3' }],
      'PROCESS_ARCHIVE',
      'ok',
      'io.g:amqp-connector:0.1.0'
    ],
    [
      'the starter label is matched case-insensitively and trimmed',
      [plain, { ...labelledStarter, label: '  spring boot STARTER ' }],
      'PROCESS_APPLICATION',
      'ok',
      'io.g:amqp-boot:0.1.0'
    ],
    ['archive with only a starter', [starter], 'PROCESS_ARCHIVE', 'starter-only', null],
    [
      'missing version (Spring Boot)',
      [plain, { ...starter, version: undefined }],
      'PROCESS_APPLICATION',
      'no-version',
      null
    ],
    [
      'missing version (archive)',
      [{ ...plain, version: undefined }, starter],
      'PROCESS_ARCHIVE',
      'no-version',
      null
    ],
    [
      'no Maven coordinate',
      [{ type: 'npm', name: 'x', version: '1' }],
      'PROCESS_APPLICATION',
      'no-maven',
      null
    ],
    ['no coordinates at all', undefined, 'PROCESS_ARCHIVE', 'no-maven', null],
    [
      'name without groupId',
      [{ type: 'maven', name: 'just-an-artifact', version: '1' }],
      'PROCESS_APPLICATION',
      'invalid-coordinate',
      null
    ],
    [
      'version the API pattern rejects',
      [{ ...plain, version: '1.0 beta' }],
      'PROCESS_APPLICATION',
      'invalid-coordinate',
      null
    ],
    [
      'Gradle dynamic version (+)',
      [{ ...plain, version: '1.+' }],
      'PROCESS_APPLICATION',
      'invalid-coordinate',
      null
    ]
  ]
  for (const [name, coordinates, pt, status, gav] of cases) {
    it(name, async () => {
      const { dependencyFor } = await load()
      const choice = dependencyFor(entry(coordinates), pt)
      expect(choice.status).toBe(status)
      expect(choice.status === 'ok' ? choice.gav : null).toBe(gav)
    })
  }

  it('reports the chosen artifactId even when it cannot be generated', async () => {
    const { dependencyFor } = await load()
    expect(
      dependencyFor(entry([{ ...starter, version: undefined }]), 'PROCESS_APPLICATION')
    ).toMatchObject({
      status: 'no-version',
      artifactId: 'amqp-connector-spring-boot-starter'
    })
  })

  it('trayDependencies keeps unresolved/missing statuses and maps ok items per project type', async () => {
    const { trayDependencies } = await load()
    const resolved = [
      { key: 'o/r/a', title: 'A', coordinates: [plain, starter], status: 'ok' as const },
      { key: 'o/r/b', title: 'B', coordinates: [], status: 'missing' as const },
      {
        key: 'o/r/c',
        title: 'C',
        coordinates: [{ ...plain, version: undefined }],
        status: 'ok' as const
      }
    ]
    expect(trayDependencies(resolved, 'PROCESS_ARCHIVE')).toEqual([
      {
        key: 'o/r/a',
        title: 'A',
        status: 'ok',
        artifactId: 'amqp-connector',
        gav: 'io.g:amqp-connector:0.1.0'
      },
      { key: 'o/r/b', title: 'B', status: 'missing' },
      { key: 'o/r/c', title: 'C', status: 'no-version', artifactId: 'amqp-connector' }
    ])
  })
})
