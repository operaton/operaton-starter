import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick, ref } from 'vue'
import type { Example } from '@/generated/types'

const replaceMock = vi.hoisted(() => vi.fn())

// Mock vue-router before importing the composable
vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useRoute: () => ({ path: '/configure', query: {} })
}))

import {
  useProjectForm as useProjectFormWith,
  configureQuery,
  configureSearch,
  MAX_DEPENDENCIES
} from '../useProjectForm'
import { useProjectTray, trayItemFor } from '@/features/marketplace/useProjectTray'

// most tests don't care about the catalog: it is "not loaded"
const useProjectForm = () => useProjectFormWith(ref(null))

const amqp: Example = {
  id: 'amqp',
  title: 'AMQP connector',
  kind: 'connector',
  path: 'amqp',
  shortDescription: 'AMQP',
  sourceRepo: 'kthoms/ext',
  coordinates: [
    {
      type: 'maven',
      name: 'io.github.kthoms.operaton.connector.amqp:amqp-connector',
      version: '0.1.0'
    },
    {
      type: 'maven',
      name: 'io.github.kthoms.operaton.connector.amqp:amqp-connector-spring-boot-starter',
      label: 'Spring Boot starter',
      version: '0.1.0'
    }
  ]
}
const noVersion: Example = {
  id: 'nover',
  title: 'No version',
  kind: 'plugin',
  path: 'nover',
  shortDescription: 'x',
  sourceRepo: 'kthoms/ext',
  coordinates: [{ type: 'maven', name: 'org.x:no-version' }]
}

beforeEach(() => {
  localStorage.clear()
  useProjectTray().clear()
  replaceMock.mockReset()
})

describe('useProjectForm', () => {
  describe('isProjectTypeFromQuery', () => {
    it('is false by default (no query params)', () => {
      const { isProjectTypeFromQuery } = useProjectForm()
      expect(isProjectTypeFromQuery.value).toBe(false)
    })

    it('is true after initFromQuery with a valid projectType', () => {
      const { isProjectTypeFromQuery, initFromQuery } = useProjectForm()
      initFromQuery({ projectType: 'PROCESS_APPLICATION' })
      expect(isProjectTypeFromQuery.value).toBe(true)
    })

    it('remains false if query has no projectType', () => {
      const { isProjectTypeFromQuery, initFromQuery } = useProjectForm()
      initFromQuery({ groupId: 'com.example' })
      expect(isProjectTypeFromQuery.value).toBe(false)
    })

    it('remains false if projectType in query is invalid', () => {
      const { isProjectTypeFromQuery, initFromQuery } = useProjectForm()
      initFromQuery({ projectType: 'INVALID_TYPE' })
      expect(isProjectTypeFromQuery.value).toBe(false)
    })
  })

  describe('two-step build system (FR10)', () => {
    it('defaults to maven category and no gradleDsl', () => {
      const { buildSystemCategory, gradleDsl, form } = useProjectForm()
      expect(buildSystemCategory.value).toBe('maven')
      expect(gradleDsl.value).toBeNull()
      expect(form.buildSystem).toBe('MAVEN')
    })

    it('initFromQuery with MAVEN sets category to maven and clears gradleDsl', () => {
      const { buildSystemCategory, gradleDsl, initFromQuery } = useProjectForm()
      initFromQuery({ buildSystem: 'MAVEN' })
      expect(buildSystemCategory.value).toBe('maven')
      expect(gradleDsl.value).toBeNull()
    })

    it('initFromQuery with GRADLE_GROOVY sets category to gradle and gradleDsl to GRADLE_GROOVY', () => {
      const { buildSystemCategory, gradleDsl, initFromQuery } = useProjectForm()
      initFromQuery({ buildSystem: 'GRADLE_GROOVY' })
      expect(buildSystemCategory.value).toBe('gradle')
      expect(gradleDsl.value).toBe('GRADLE_GROOVY')
    })

    it('initFromQuery with GRADLE_KOTLIN sets category to gradle and gradleDsl to GRADLE_KOTLIN', () => {
      const { buildSystemCategory, gradleDsl, initFromQuery } = useProjectForm()
      initFromQuery({ buildSystem: 'GRADLE_KOTLIN' })
      expect(buildSystemCategory.value).toBe('gradle')
      expect(gradleDsl.value).toBe('GRADLE_KOTLIN')
    })

    it('switching buildSystemCategory to gradle without DSL makes form invalid (buildSystem error)', async () => {
      const { buildSystemCategory, gradleDsl, errors } = useProjectForm()
      buildSystemCategory.value = 'gradle'
      gradleDsl.value = null
      await nextTick()
      expect(errors.value.buildSystem).toBeTruthy()
    })

    it('switching to gradle and selecting GRADLE_KOTLIN clears build system error', async () => {
      const { buildSystemCategory, gradleDsl, errors } = useProjectForm()
      buildSystemCategory.value = 'gradle'
      gradleDsl.value = 'GRADLE_KOTLIN'
      await nextTick()
      expect(errors.value.buildSystem).toBeUndefined()
    })
  })

  describe('conditional rendering flags (FR45, FR46)', () => {
    it('PROCESS_APPLICATION: deploymentTarget error absent, githubActions no error', () => {
      const { errors, initFromQuery } = useProjectForm()
      initFromQuery({ projectType: 'PROCESS_APPLICATION' })
      expect(errors.value.deploymentTarget).toBeUndefined()
    })

    it('PROCESS_ARCHIVE without deploymentTarget produces a validation error', () => {
      const { form, errors } = useProjectForm()
      form.projectType = 'PROCESS_ARCHIVE'
      delete form.deploymentTarget
      expect(errors.value.deploymentTarget).toBeTruthy()
    })

    it('PROCESS_ARCHIVE with deploymentTarget clears deploymentTarget error', () => {
      const { form, errors } = useProjectForm()
      form.projectType = 'PROCESS_ARCHIVE'
      form.deploymentTarget = 'TOMCAT'
      expect(errors.value.deploymentTarget).toBeUndefined()
    })

    it('PROCESS_ARCHIVE forces githubActions off when the toggle is hidden', async () => {
      const { form } = useProjectForm()
      form.githubActions = true
      form.projectType = 'PROCESS_ARCHIVE'
      await nextTick()
      expect(form.githubActions).toBe(false)
    })

    it('restores the previous githubActions choice when switching back from PROCESS_ARCHIVE', async () => {
      const { form } = useProjectForm()
      form.githubActions = true
      form.projectType = 'PROCESS_ARCHIVE'
      await nextTick()
      form.projectType = 'PROCESS_APPLICATION'
      await nextTick()
      expect(form.githubActions).toBe(true)
    })

    it('PROCESS_ARCHIVE forces dockerCompose off and restores it when switching back', async () => {
      const { form } = useProjectForm()
      form.dockerCompose = true
      form.projectType = 'PROCESS_ARCHIVE'
      await nextTick()
      expect(form.dockerCompose).toBe(false)
      form.projectType = 'DMN_PROJECT'
      await nextTick()
      expect(form.dockerCompose).toBe(true)
    })

    it('a shared PROCESS_ARCHIVE link with dockerCompose=true leaves dockerCompose off', async () => {
      const { form, initFromQuery } = useProjectForm()
      initFromQuery({
        projectType: 'PROCESS_ARCHIVE',
        deploymentTarget: 'TOMCAT',
        dockerCompose: 'true'
      })
      await nextTick()
      expect(form.dockerCompose).toBe(false)
    })
  })

  describe('extensions (project tray → dependencies)', () => {
    it('sends no dependencies key for an empty tray', () => {
      const { requestConfig, dependencies } = useProjectFormWith(ref([amqp]))
      expect(dependencies.value).toEqual([])
      expect('dependencies' in requestConfig.value).toBe(false)
    })

    it('derives dependencies from the tray and the project type', async () => {
      const { form, requestConfig, extensions } = useProjectFormWith(ref([amqp, noVersion]))
      useProjectTray().add(trayItemFor(amqp))
      useProjectTray().add(trayItemFor(noVersion))
      expect(requestConfig.value.dependencies).toEqual([
        'io.github.kthoms.operaton.connector.amqp:amqp-connector-spring-boot-starter:0.1.0'
      ])
      // the item without a version is kept visible, not dropped silently
      expect(extensions.value.map((e) => e.status)).toEqual(['ok', 'no-version'])
      form.projectType = 'PROCESS_ARCHIVE'
      await nextTick()
      expect(requestConfig.value.dependencies).toEqual([
        'io.github.kthoms.operaton.connector.amqp:amqp-connector:0.1.0'
      ])
    })

    it('blocks generation while the catalog is not available and the tray is not empty', () => {
      useProjectTray().add(trayItemFor(amqp))
      const { errors, isValid, requestConfig } = useProjectFormWith(ref(null))
      expect(errors.value.extensions).toContain('catalog is not available')
      expect(isValid.value).toBe(false)
      expect(requestConfig.value.dependencies).toBeUndefined()
    })

    it(`rejects more than ${MAX_DEPENDENCIES} dependencies`, () => {
      const many: Example[] = Array.from({ length: MAX_DEPENDENCIES + 1 }, (_, i) => ({
        ...noVersion,
        id: `p${i}`,
        coordinates: [{ type: 'maven', name: `org.x:p${i}`, version: '1.0' }]
      }))
      const { errors } = useProjectFormWith(ref(many))
      many.forEach((e) => useProjectTray().add(trayItemFor(e)))
      expect(errors.value.extensions).toContain(`at most ${MAX_DEPENDENCIES}`)
    })

    it('rejects the same artifact in two versions', () => {
      const other: Example = {
        ...amqp,
        id: 'amqp2',
        coordinates: [{ ...amqp.coordinates![1]!, version: '0.2.0' }]
      }
      const { errors } = useProjectFormWith(ref([amqp, other]))
      useProjectTray().add(trayItemFor(amqp))
      useProjectTray().add(trayItemFor(other))
      expect(errors.value.extensions).toContain(
        'amqp-connector-spring-boot-starter is added in two versions'
      )
    })

    it('a link with extensions sets the tray to exactly those keys, resolved against the catalog', () => {
      useProjectTray().add(trayItemFor(noVersion))
      const { initFromQuery, extensions, requestConfig } = useProjectFormWith(
        ref([amqp, noVersion])
      )
      initFromQuery({ extensions: ['kthoms/ext/amqp', 'gone/repo/x'] })
      expect(useProjectTray().items.value.map((i) => i.key)).toEqual([
        'kthoms/ext/amqp',
        'gone/repo/x'
      ])
      expect(extensions.value.map((e) => [e.title, e.status])).toEqual([
        ['AMQP connector', 'ok'],
        ['gone/repo/x', 'missing']
      ])
      expect(requestConfig.value.dependencies).toHaveLength(1)
    })

    it('a single extensions value is accepted; without the param the tray stays as is', () => {
      useProjectTray().add(trayItemFor(noVersion))
      const a = useProjectFormWith(ref([amqp, noVersion]))
      a.initFromQuery({ groupId: 'com.acme' })
      expect(useProjectTray().items.value.map((i) => i.key)).toEqual(['kthoms/ext/nover'])
      a.initFromQuery({ extensions: 'kthoms/ext/amqp' })
      expect(useProjectTray().items.value.map((i) => i.key)).toEqual(['kthoms/ext/amqp'])
    })

    it('applies a link before the catalog loads and refreshes the titles once it does', async () => {
      const catalog = ref<Example[] | null>(null)
      const { initFromQuery, extensions } = useProjectFormWith(catalog)
      initFromQuery({ extensions: ['kthoms/ext/amqp'] })
      expect(extensions.value[0]).toMatchObject({ title: 'kthoms/ext/amqp', status: 'unresolved' })
      catalog.value = [amqp]
      await nextTick()
      expect(useProjectTray().items.value[0]!.title).toBe('AMQP connector')
      expect(extensions.value[0]).toMatchObject({ title: 'AMQP connector', status: 'ok' })
    })

    it('keeps an extension removed while the catalog was still loading removed', async () => {
      const catalog = ref<Example[] | null>(null)
      const { initFromQuery, extensions, tray } = useProjectFormWith(catalog)
      initFromQuery({ extensions: ['kthoms/ext/amqp', 'kthoms/ext/nover'] })
      expect(extensions.value).toHaveLength(2)
      tray.remove('kthoms/ext/amqp')
      catalog.value = [amqp, noVersion]
      await nextTick()
      expect(useProjectTray().items.value.map((i) => i.key)).toEqual(['kthoms/ext/nover'])
      expect(extensions.value.map((e) => [e.key, e.title])).toEqual([
        ['kthoms/ext/nover', 'No version']
      ])
    })

    it('writes the tray keys to the URL as repeatable extensions and never the dependencies', async () => {
      const { form } = useProjectFormWith(ref([amqp]))
      useProjectTray().add(trayItemFor(amqp))
      await nextTick()
      const last = replaceMock.mock.calls.at(-1)![0]
      expect(last.query.extensions).toEqual(['kthoms/ext/amqp'])
      expect(last.query.dependencies).toBeUndefined()
      form.groupId = 'com.acme'
      await nextTick()
      expect(replaceMock.mock.calls.at(-1)![0].query).toMatchObject({
        groupId: 'com.acme',
        extensions: ['kthoms/ext/amqp']
      })
    })

    it('round-trips: the shareable link reopens with the same tray and config', () => {
      const first = useProjectFormWith(ref([amqp]))
      useProjectTray().add(trayItemFor(amqp))
      first.form.groupId = 'com.acme'
      const search = new URL(first.shareableUrl.value).searchParams
      expect(search.getAll('extensions')).toEqual(['kthoms/ext/amqp'])
      expect(search.has('dependencies')).toBe(false)
      useProjectTray().clear()
      const second = useProjectFormWith(ref([amqp]))
      const query: Record<string, string | string[]> = {}
      for (const key of new Set(search.keys())) {
        const all = search.getAll(key)
        query[key] = key === 'extensions' ? all : all[0]!
      }
      second.initFromQuery(query)
      expect(second.form.groupId).toBe('com.acme')
      expect(second.requestConfig.value.dependencies).toEqual(
        first.requestConfig.value.dependencies
      )
    })

    it('configureQuery/configureSearch skip dependencies and repeat extensions', () => {
      const config = {
        projectType: 'PROCESS_APPLICATION' as const,
        buildSystem: 'MAVEN' as const,
        groupId: 'g',
        artifactId: 'a',
        projectName: 'n',
        dependencies: ['a:b:1']
      }
      expect(configureQuery(config, [])).toEqual({
        projectType: 'PROCESS_APPLICATION',
        buildSystem: 'MAVEN',
        groupId: 'g',
        artifactId: 'a',
        projectName: 'n'
      })
      expect(configureSearch(config, ['o/r/x', 'o/r/y'])).toContain(
        'extensions=o%2Fr%2Fx&extensions=o%2Fr%2Fy'
      )
    })
  })

  describe('input validation (mirrors server rules)', () => {
    const bad = ['x</groupId>', "a'b", 'a"b', '${x}', '../x', 'a'.repeat(101)]

    it('accepts the default values', () => {
      const { errors, isValid } = useProjectForm()
      expect(errors.value).toEqual({})
      expect(isValid.value).toBe(true)
    })

    it('accepts valid values at the length limits', () => {
      const { form, errors } = useProjectForm()
      form.groupId = 'a'.repeat(100)
      form.artifactId = 'a'.repeat(100)
      form.projectName = 'A'.repeat(100)
      form.version = '1'.repeat(64)
      expect(errors.value).toEqual({})
    })

    it('accepts typical values', () => {
      const { form, errors } = useProjectForm()
      form.groupId = 'org.operaton.dev_x'
      form.artifactId = 'my-app-2'
      form.projectName = 'My App_v1.2 - demo'
      form.version = '2.0.0-RC.1_x'
      expect(errors.value).toEqual({})
    })

    it.each(bad)('rejects %s in groupId, artifactId, projectName and version', (v) => {
      const { form, errors } = useProjectForm()
      form.groupId = v
      form.artifactId = v
      form.projectName = v
      form.version = v
      if (v.length > 100) {
        // 101 'a's: letters only, so only the length rule can reject groupId/artifactId/projectName
        expect(errors.value.groupId).toMatch(/at most 100/)
        expect(errors.value.artifactId).toMatch(/at most 100/)
        expect(errors.value.projectName).toMatch(/at most 100/)
        expect(errors.value.version).toMatch(/at most 64/)
      } else {
        expect(errors.value.groupId).toBeTruthy()
        expect(errors.value.artifactId).toBeTruthy()
        expect(errors.value.projectName).toBeTruthy()
        expect(errors.value.version).toBeTruthy()
      }
    })

    it('rejects a version of 65 characters and a leading separator', () => {
      const { form, errors } = useProjectForm()
      form.version = '1'.repeat(65)
      expect(errors.value.version).toMatch(/at most 64/)
      form.version = '-1.0'
      expect(errors.value.version).toBeTruthy()
      form.projectName = ' leading'
      expect(errors.value.projectName).toBeTruthy()
    })

    it.each(['com.my-co', 'a..b', 'com.', '.com', '1com.x'])(
      'rejects groupId %s, which makes no valid Java package',
      (g) => {
        const { form, errors } = useProjectForm()
        form.groupId = g
        expect(errors.value.groupId).toBeTruthy()
      }
    )

    it.each(['com.class', 'org.true.x', 'int'])(
      'rejects groupId %s with a Java keyword segment',
      (g) => {
        const { form, errors } = useProjectForm()
        form.groupId = g
        expect(errors.value.groupId).toContain('Java keyword')
      }
    )

    it.each(['class', 'int', 'cl-ass'])(
      'rejects artifactId %s that becomes a Java keyword',
      (a) => {
        const { form, errors } = useProjectForm()
        form.artifactId = a
        expect(errors.value.artifactId).toContain('Java keyword')
      }
    )

    it.each(['My Process.', 'My Process '])(
      'rejects projectName %j ending in . or a space',
      (n) => {
        const { form, errors } = useProjectForm()
        form.projectName = n
        expect(errors.value.projectName).toBeTruthy()
      }
    )

    it('accepts _x.y and org.acme_co.x as groupId', () => {
      const { form, errors } = useProjectForm()
      form.groupId = '_x.y'
      expect(errors.value.groupId).toBeUndefined()
      form.groupId = 'org.acme_co.x'
      expect(errors.value.groupId).toBeUndefined()
    })

    it('shows the projectName message from the spec', () => {
      const { form, errors } = useProjectForm()
      form.projectName = "a'b"
      expect(errors.value.projectName).toContain("letters, digits, spaces, '.', '_' and '-'")
    })

    it('a shared link with invalid values loads them, flags the errors and stays invalid', () => {
      const { form, errors, isValid, initFromQuery } = useProjectForm()
      initFromQuery({
        groupId: 'x</groupId>',
        artifactId: '../x',
        projectName: '${x}',
        version: 'a"b'
      })
      expect(form.groupId).toBe('x</groupId>')
      expect(errors.value.groupId).toBeTruthy()
      expect(errors.value.artifactId).toBeTruthy()
      expect(errors.value.projectName).toBeTruthy()
      expect(errors.value.version).toBeTruthy()
      expect(isValid.value).toBe(false)
    })

    it('a shared link with valid values round-trips groupId, artifactId, projectName and version', () => {
      const { form, errors, initFromQuery } = useProjectForm()
      initFromQuery({
        groupId: 'com.acme',
        artifactId: 'acme-app',
        projectName: 'Acme App',
        version: '3.1.0'
      })
      expect(form.version).toBe('3.1.0')
      expect(form.projectName).toBe('Acme App')
      expect(errors.value).toEqual({})
    })
  })
})
