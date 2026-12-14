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
})
