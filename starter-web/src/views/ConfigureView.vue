<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { useMetadata } from '@/composables/useMetadata'
import { useProjectForm } from '@/composables/useProjectForm'
import { useGenerate } from '@/composables/useGenerate'
import ErrorBanner from '@/components/ErrorBanner.vue'
import OptionGroup, { type Option } from '@/features/configure/OptionGroup.vue'
import SwitchRow from '@/features/configure/SwitchRow.vue'
import ProgressStrip from '@/features/configure/ProgressStrip.vue'
import FieldHeader from '@/features/configure/FieldHeader.vue'
import { javaPackage } from '@/features/configure/cli'
import FileTreePreview from '@/components/FileTreePreview.vue'
import ActionPanel from '@/components/ActionPanel.vue'
import ExtensionsSection from '@/features/configure/ExtensionsSection.vue'
import { trayItemFor } from '@/features/marketplace/useProjectTray'
import type { Example } from '@/generated/types'

const route = useRoute()
const {
  data: metadata,
  isLoading: metadataLoading,
  error: metadataError,
  reload: reloadMetadata
} = useMetadata()
// null while the catalog is loading or failed to load (the tray then resolves as 'unresolved')
const catalog = computed<Example[] | null>(() => metadata.value?.examples ?? null)
const {
  form,
  errors,
  isValid,
  initFromQuery,
  isProjectTypeFromQuery,
  buildSystemCategory,
  gradleDsl,
  tray,
  extensions,
  extensionKeys,
  requestConfig
} = useProjectForm(catalog)
function addExtension(entry: Example) {
  tray.add(trayItemFor(entry))
}
const { isGenerating, error: generateError, generate } = useGenerate()

const successMsg = ref<string | null>(null)
const downloaded = ref(false)
const moreToggled = ref(false)
const hasGroupIdQuery = computed(
  () => typeof route.query.groupId === 'string' && route.query.groupId.trim().length > 0
)

// Initialize from query params.
// With a projectType param (card/use-case arrival): lock project type as read-only.
// Without projectType param (Configure Now, direct URL, bookmark): pre-select PROCESS_APPLICATION
// and leave project type editable.
onMounted(() => {
  initFromQuery(route.query)
})

// "← Change" stays on /configure with the project type param removed (other params kept) and unlocks the selector.
const changeTarget = computed(() => {
  const query = { ...route.query }
  delete query.projectType
  return { path: '/configure', query }
})
watch(
  () => route.query.projectType,
  (pt) => {
    if (pt === undefined) isProjectTypeFromQuery.value = false
  }
)

// FR-2.4: if PROCESS_APPLICATION is absent from metadata, fall back to the first available type
watch(
  () => metadata.value?.projectTypes,
  (types) => {
    if (!types?.length || isProjectTypeFromQuery.value) return
    const valid = types.some((pt) => pt.id === form.projectType)
    if (!valid) {
      form.projectType = types[0].id as typeof form.projectType
    }
  },
  { immediate: true }
)

watch(
  () => metadata.value?.defaultGroupId,
  (defaultGroupId) => {
    if (!defaultGroupId || hasGroupIdQuery.value) {
      return
    }
    if (form.groupId === 'org.operaton.example' || form.groupId === 'com.example') {
      form.groupId = defaultGroupId
    }
  },
  { immediate: true }
)

// The progress strip's "Download" step is done only for the config that was downloaded.
watch(
  requestConfig,
  () => {
    downloaded.value = false
  },
  { deep: true }
)

// Name and version live under "More"; keep it open while either has an error.
const moreOpen = computed(
  () => moreToggled.value || !!errors.value.projectName || !!errors.value.version
)

// Same rule as ProjectConfig.javaPackage(); only shown while both parts are valid.
const packageName = computed(() =>
  errors.value.groupId || errors.value.artifactId
    ? null
    : javaPackage(form.groupId, form.artifactId)
)

// One-line card hints; the full metadata description stays in the tooltip and the "?" help.
const TYPE_HINTS: Record<string, string> = {
  PROCESS_APPLICATION: 'Spring Boot, embedded engine',
  PROCESS_ARCHIVE: 'WAR for a shared engine',
  DMN_PROJECT: 'Decisions only'
}
const typeOptions = computed<Option[]>(() =>
  (metadata.value?.projectTypes ?? []).map((pt) => ({
    value: pt.id,
    label: pt.displayName,
    hint: TYPE_HINTS[pt.id] ?? pt.description,
    title: pt.description
  }))
)
const typeHelp = computed(() =>
  (metadata.value?.projectTypes ?? [])
    .map((pt) => `${pt.displayName}: ${pt.description}`)
    .join('\n')
)
const buildOptions: Option[] = [
  { value: 'MAVEN', label: 'Maven' },
  { value: 'GRADLE_GROOVY', label: 'Gradle · Groovy' },
  { value: 'GRADLE_KOTLIN', label: 'Gradle · Kotlin' }
]
const javaOptions = computed<Option[]>(() =>
  (metadata.value?.globalOptions.javaVersions.options ?? [17, 21, 25]).map((v) => ({
    value: v,
    label: String(v)
  }))
)
const deploymentOptions: Option[] = [
  { value: 'TOMCAT', label: 'Tomcat' },
  { value: 'STANDALONE_ENGINE', label: 'Standalone Engine' }
]
const updaterOptions: Option[] = [
  { value: 'RENOVATE', label: 'Renovate' },
  { value: 'DEPENDABOT', label: 'Dependabot' }
]

// The category/DSL refs in useProjectForm stay the source of truth (they drive validation and
// form.buildSystem); the single segmented control maps onto them.
const buildChoice = computed<string | null>(() =>
  buildSystemCategory.value === 'maven' ? 'MAVEN' : gradleDsl.value
)
function setBuild(value: string | number) {
  if (value === 'MAVEN') {
    buildSystemCategory.value = 'maven'
    gradleDsl.value = null
  } else {
    buildSystemCategory.value = 'gradle'
    gradleDsl.value = value as 'GRADLE_GROOVY' | 'GRADLE_KOTLIN'
  }
}

// Selected project type manifest
const selectedTypeManifest = computed(() => {
  return (
    metadata.value?.projectTypes.find((pt) => pt.id === form.projectType)?.templateManifest ?? []
  )
})

// Display name for read-only project type banner
const projectTypeDisplayName = computed(() => {
  return (
    metadata.value?.projectTypes.find((pt) => pt.id === form.projectType)?.displayName ??
    form.projectType
  )
})

async function handleGenerate() {
  if (!isValid.value) return
  successMsg.value = null
  const ok = await generate({ ...requestConfig.value }, form.artifactId)
  if (ok) {
    downloaded.value = true
    successMsg.value = `Downloaded ${form.artifactId}.zip`
    setTimeout(() => {
      successMsg.value = null
    }, 4000)
  }
}

// Help text map
const helpText: Record<string, string> = {
  groupId:
    'The Maven group ID, typically your reverse domain name (e.g. com.example). Used as the Java package root.',
  artifactId:
    'The Maven artifact ID, used as the project folder name and Spring application name (e.g. my-process-app).',
  projectName: 'A human-readable name for your project, shown in the README and Maven POM.',
  projectType:
    'Process Application: embedded engine in Spring Boot. Process Archive: deploys to a shared engine (Tomcat, standalone).',
  buildSystem:
    'Maven: industry standard, widest tooling support. Gradle Groovy/Kotlin: faster builds, more expressive DSL.',
  javaVersion:
    'Java version to target. Java 17 is the current LTS; 21 is the next LTS with virtual threads.',
  deploymentTarget:
    'Tomcat: deploy as WAR to an application server. Standalone Engine: deploy to a standalone Operaton engine.',
  dependencyUpdater:
    'Renovate: flexible config, works across ecosystems. Dependabot: native GitHub integration, zero config.',
  dockerCompose: 'Generates a docker-compose.yml for running the application locally with Docker.',
  githubActions: 'Generates a GitHub Actions CI workflow that passes green on first push.'
}
</script>

<template>
  <div class="min-h-screen bg-page text-ink flex flex-col">
    <h1 class="sr-only">Configure your project</h1>

    <div class="bg-white border-b border-line">
      <div class="max-w-[1280px] mx-auto px-6 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <ProgressStrip :downloaded="downloaded" />
        <span class="text-[13px] text-body2">Changes save to the link automatically</span>
      </div>
    </div>

    <div
      class="flex-1 w-full max-w-[1280px] mx-auto px-6 pt-7 pb-10 flex flex-wrap gap-6 items-start box-border"
    >
      <div class="basis-full flex flex-col gap-3 empty:hidden">
        <ErrorBanner :error="metadataError" />
        <ErrorBanner :error="generateError" />
        <div
          v-if="successMsg"
          role="status"
          aria-live="polite"
          class="text-sm text-green-800 bg-green-50 border border-green-200 rounded-lg p-3"
        >
          ✓ {{ successMsg }}
        </div>
      </div>

      <form
        id="configure-form"
        novalidate
        class="flex-[1_1_460px] min-w-0 flex flex-col gap-5"
        @submit.prevent="handleGenerate"
      >
        <!-- Project type -->
        <section class="bg-white border border-line rounded-[14px] p-6 flex flex-col gap-4">
          <h2 class="m-0 text-base font-bold">Project type</h2>
          <FieldHeader
            v-if="typeHelp"
            label="About the project types"
            :help="typeHelp"
            help-id="projectType-help"
          />
          <div
            v-if="metadataLoading && !metadata"
            class="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-[10px]"
            aria-busy="true"
          >
            <div
              v-for="i in 3"
              :key="i"
              class="min-h-[76px] rounded-[10px] bg-chip animate-pulse"
            />
          </div>
          <p v-else-if="!typeOptions.length" class="m-0 text-sm text-body2">
            Project types could not be loaded. Reload the page to try again.
          </p>
          <template v-else>
            <OptionGroup
              label="Project type"
              variant="cards"
              :options="typeOptions"
              :model-value="form.projectType"
              :locked="isProjectTypeFromQuery"
              :describedby="isProjectTypeFromQuery ? 'projectType-locked' : undefined"
              @update:model-value="form.projectType = $event as typeof form.projectType"
            />
            <p
              v-if="isProjectTypeFromQuery"
              id="projectType-locked"
              class="m-0 text-[13px] text-body2"
            >
              The project type was set by the link you followed and cannot be changed here.
              <RouterLink
                :to="changeTarget"
                class="font-semibold text-primary underline"
                data-testid="change-project-type"
                >← Change</RouterLink
              >
            </p>
          </template>
          <p v-if="errors.projectType" role="alert" class="m-0 text-xs text-red-600">
            {{ errors.projectType }}
          </p>
        </section>

        <!-- Identity -->
        <section class="bg-white border border-line rounded-[14px] p-6 flex flex-col gap-4">
          <h2 class="m-0 text-base font-bold">Identity</h2>
          <div class="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3.5">
            <div class="flex flex-col gap-1.5 min-w-0">
              <FieldHeader
                for-id="groupId"
                label="Group ID"
                :help="helpText.groupId"
                help-id="groupId-help"
              />
              <input
                id="groupId"
                v-model="form.groupId"
                type="text"
                autocomplete="off"
                spellcheck="false"
                class="w-full min-h-[44px] px-3 py-2.5 text-sm font-mono border rounded-lg text-ink"
                :class="errors.groupId ? 'border-red-600' : 'border-line-strong'"
                :aria-invalid="errors.groupId ? 'true' : undefined"
                :aria-describedby="errors.groupId ? 'groupId-error' : undefined"
              />
              <p
                v-if="errors.groupId"
                id="groupId-error"
                role="alert"
                class="m-0 text-xs text-red-600"
              >
                {{ errors.groupId }}
              </p>
            </div>
            <div class="flex flex-col gap-1.5 min-w-0">
              <FieldHeader
                for-id="artifactId"
                label="Artifact ID"
                :help="helpText.artifactId"
                help-id="artifactId-help"
              />
              <input
                id="artifactId"
                v-model="form.artifactId"
                type="text"
                autocomplete="off"
                spellcheck="false"
                class="w-full min-h-[44px] px-3 py-2.5 text-sm font-mono border rounded-lg text-ink"
                :class="errors.artifactId ? 'border-red-600' : 'border-line-strong'"
                :aria-invalid="errors.artifactId ? 'true' : undefined"
                :aria-describedby="errors.artifactId ? 'artifactId-error' : undefined"
              />
              <p
                v-if="errors.artifactId"
                id="artifactId-error"
                role="alert"
                class="m-0 text-xs text-red-600"
              >
                {{ errors.artifactId }}
              </p>
            </div>
          </div>
          <p class="m-0 text-[13px] text-body2 break-words">
            <template v-if="packageName"
              >Package <code class="font-mono text-ink">{{ packageName }}</code> ·
            </template>
            <button
              type="button"
              class="min-h-[40px] px-1 font-semibold text-primary underline"
              :aria-expanded="moreOpen ? 'true' : 'false'"
              aria-controls="identity-more"
              @click="moreToggled = !moreToggled"
            >
              {{ moreOpen ? 'Hide' : 'More' }}: name and version
            </button>
          </p>
          <div
            v-show="moreOpen"
            id="identity-more"
            class="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3.5"
          >
            <div class="flex flex-col gap-1.5 min-w-0">
              <FieldHeader
                for-id="projectName"
                label="Project name"
                :help="helpText.projectName"
                help-id="projectName-help"
              />
              <input
                id="projectName"
                v-model="form.projectName"
                type="text"
                class="w-full min-h-[44px] px-3 py-2.5 text-sm border rounded-lg text-ink"
                :class="errors.projectName ? 'border-red-600' : 'border-line-strong'"
                :aria-invalid="errors.projectName ? 'true' : undefined"
                :aria-describedby="errors.projectName ? 'projectName-error' : undefined"
              />
              <p
                v-if="errors.projectName"
                id="projectName-error"
                role="alert"
                class="m-0 text-xs text-red-600"
              >
                {{ errors.projectName }}
              </p>
            </div>
            <div class="flex flex-col gap-1.5 min-w-0">
              <FieldHeader for-id="version" label="Version" help-id="version-help" />
              <input
                id="version"
                v-model="form.version"
                type="text"
                autocomplete="off"
                class="w-full min-h-[44px] px-3 py-2.5 text-sm font-mono border rounded-lg text-ink"
                :class="errors.version ? 'border-red-600' : 'border-line-strong'"
                :aria-invalid="errors.version ? 'true' : undefined"
                :aria-describedby="errors.version ? 'version-error' : undefined"
              />
              <p
                v-if="errors.version"
                id="version-error"
                role="alert"
                class="m-0 text-xs text-red-600"
              >
                {{ errors.version }}
              </p>
            </div>
          </div>
        </section>

        <!-- Build -->
        <section class="bg-white border border-line rounded-[14px] p-6 flex flex-col gap-[18px]">
          <h2 class="m-0 text-base font-bold">Build</h2>

          <div v-if="form.projectType === 'PROCESS_ARCHIVE'" class="flex flex-col gap-2">
            <FieldHeader
              label="Deployment target"
              :help="helpText.deploymentTarget"
              help-id="deploymentTarget-help"
            />
            <OptionGroup
              label="Deployment target"
              variant="segmented"
              :options="deploymentOptions"
              :model-value="form.deploymentTarget"
              @update:model-value="form.deploymentTarget = $event as 'TOMCAT' | 'STANDALONE_ENGINE'"
            />
            <p v-if="errors.deploymentTarget" role="alert" class="m-0 text-xs text-red-600">
              {{ errors.deploymentTarget }}
            </p>
          </div>

          <div class="flex flex-col gap-2">
            <FieldHeader
              label="Build tool"
              :help="helpText.buildSystem"
              help-id="buildSystem-help"
            />
            <OptionGroup
              label="Build tool"
              variant="segmented"
              :options="buildOptions"
              :model-value="buildChoice"
              @update:model-value="setBuild"
            />
            <p v-if="errors.buildSystem" role="alert" class="m-0 text-xs text-red-600">
              {{ errors.buildSystem }}
            </p>
          </div>

          <div class="flex flex-col gap-2">
            <FieldHeader label="Java" :help="helpText.javaVersion" help-id="javaVersion-help" />
            <OptionGroup
              label="Java version"
              variant="chips"
              :options="javaOptions"
              :model-value="form.javaVersion"
              @update:model-value="form.javaVersion = $event as typeof form.javaVersion"
            />
            <p v-if="errors.javaVersion" role="alert" class="m-0 text-xs text-red-600">
              {{ errors.javaVersion }}
            </p>
          </div>
        </section>

        <!-- Extensions -->
        <ExtensionsSection
          :extensions="extensions"
          :catalog="catalog"
          :loading="metadataLoading"
          :error="metadataError"
          :project-type="form.projectType"
          :invalid="errors.extensions"
          @add="addExtension"
          @remove="tray.remove"
          @retry="reloadMetadata()"
        />

        <!-- Extras -->
        <section class="bg-white border border-line rounded-[14px] px-6 py-2 flex flex-col">
          <h2 class="mt-4 mb-1 text-base font-bold">Extras</h2>
          <SwitchRow
            v-if="form.projectType !== 'PROCESS_ARCHIVE'"
            id="switch-github-actions"
            label="GitHub Actions"
            :hint="helpText.githubActions"
            :model-value="!!form.githubActions"
            @update:model-value="form.githubActions = $event"
          />
          <SwitchRow
            v-if="form.projectType !== 'PROCESS_ARCHIVE'"
            id="switch-docker-compose"
            label="Docker Compose"
            :hint="helpText.dockerCompose"
            :model-value="!!form.dockerCompose"
            @update:model-value="form.dockerCompose = $event"
          />
          <SwitchRow
            id="switch-dependency-updates"
            label="Dependency updates"
            :hint="helpText.dependencyUpdater"
            :model-value="!!form.dependencyUpdater"
            @update:model-value="form.dependencyUpdater = $event ? 'RENOVATE' : undefined"
          />
          <div v-if="form.dependencyUpdater" class="pb-4">
            <OptionGroup
              label="Dependency updater"
              variant="segmented"
              :options="updaterOptions"
              :model-value="form.dependencyUpdater"
              @update:model-value="form.dependencyUpdater = $event as 'RENOVATE' | 'DEPENDABOT'"
            />
          </div>
          <p v-if="errors.dependencyUpdater" role="alert" class="m-0 pb-3 text-xs text-red-600">
            {{ errors.dependencyUpdater }}
          </p>
        </section>
      </form>

      <!-- Preview -->
      <div class="flex-[1_1_560px] min-w-0 min-[1100px]:sticky min-[1100px]:top-20">
        <FileTreePreview
          :manifest="selectedTypeManifest"
          :config="requestConfig"
          :loading="metadataLoading && !metadata"
        />
      </div>
    </div>

    <div class="sticky bottom-0 z-10">
      <ActionPanel
        form-id="configure-form"
        :config="requestConfig"
        :extension-keys="extensionKeys"
        :extensions="extensions"
        :is-valid="isValid"
        :is-generating="isGenerating"
        :type-label="projectTypeDisplayName"
      />
    </div>
  </div>
</template>
