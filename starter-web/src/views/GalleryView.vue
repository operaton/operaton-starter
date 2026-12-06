<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useMetadata } from '@/composables/useMetadata'
import { useExamples } from '@/features/examples/useExamples'
import { useGalleryFilters } from '@/features/examples/useGalleryFilters'
import { useExampleDownload } from '@/features/examples/useExampleDownload'
import CollapsibleSection from '@/components/CollapsibleSection.vue'
import ProjectTypeCard from '@/components/ProjectTypeCard.vue'
import SkeletonCard from '@/components/SkeletonCard.vue'
import ErrorBanner from '@/components/ErrorBanner.vue'
import GallerySearchBar from '@/features/examples/GallerySearchBar.vue'
import ExampleGalleryCard from '@/features/examples/ExampleGalleryCard.vue'
import ExamplesEmptyState from '@/features/examples/ExamplesEmptyState.vue'

const { data: metadata, isLoading, error } = useMetadata()
const router = useRouter()
const galleryRef = ref<HTMLElement | null>(null)

// Composables for examples gallery
const { examples, runtimes, buildSystems, complexities, bpmnConcepts } = useExamples()
const { filters, filteredExamples, hasActiveFilters, toggleFilter, setQuery, setKind, clear } = useGalleryFilters(examples)
const { getStatus, download, retry } = useExampleDownload()

const extensionSections = [
  { kind: 'connector', id: 'connectors', title: 'Connectors', description: 'Connect processes to messaging, storage, databases, AI and other systems.' },
  { kind: 'plugin', id: 'plugins', title: 'Plugins', description: 'Engine plugins for history, metrics, tracing, identity, testing and more.' },
  { kind: 'client-sdk', id: 'client-sdks', title: 'Client SDKs', description: 'External task clients for Go, JavaScript, Python and Rust.' },
] as const

const exampleEntries = computed(() => filteredExamples.value.filter(ex => (ex.kind ?? 'example') === 'example'))
const entriesByKind = computed(() => {
  const map: Record<string, typeof filteredExamples.value> = {}
  filteredExamples.value.forEach(ex => {
    const k = ex.kind ?? 'example'
    ;(map[k] ??= []).push(ex)
  })
  return map
})
const hasKind = (kind: string) => examples.value.some(ex => (ex.kind ?? 'example') === kind)
// While searching/filtering, hide sections without matches; otherwise show every section that has entries.
const isNarrowed = computed(() => hasActiveFilters.value || filters.value.query.length > 0)
const showSection = (kind: string) => hasKind(kind) && (!isNarrowed.value || (entriesByKind.value[kind]?.length ?? 0) > 0)
const visibleExtensionSections = computed(() => extensionSections.filter(sec => showSection(sec.kind)))

const integrations = computed(() => {
  const ints = new Set<string>()
  examples.value.forEach(ex => {
    ex.integrations?.forEach(int => ints.add(int))
  })
  return Array.from(ints).sort()
})

function scrollToGallery() {
  galleryRef.value?.scrollIntoView({ behavior: 'smooth' })
}

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
}

function goToConfigure() {
  router.push('/configure')
}

function handleExampleDownload(exampleId: string) {
  const example = examples.value.find(ex => ex.id === exampleId)
  if (example) {
    download(example)
  }
}
</script>

<template>
  <div>
    <!-- Hero Section -->
    <section class="bg-gradient-to-b from-neutral-0 to-neutral-50 border-b border-neutral-200 py-16 px-6 md:px-8 text-center">
      <h1 class="text-3xl md:text-4xl font-bold text-neutral-900 mb-3">
        Start your Operaton project
      </h1>
      <p class="text-lg text-neutral-500 max-w-xl mx-auto mb-8">
        Generate ready-to-run Operaton projects, explore runnable examples, and find connectors, plugins and client SDKs — all in one place.
      </p>
      <div class="flex flex-col sm:flex-row gap-3 justify-center">
        <button
          type="button"
          class="bg-primary text-white px-6 py-3 rounded-s font-semibold text-base hover:bg-primary-dark transition-colors"
          @click="goToConfigure"
        >
          Configure Now →
        </button>
        <button
          type="button"
          class="border border-primary text-primary px-6 py-3 rounded-s font-semibold text-base hover:bg-primary/5 transition-colors"
          @click="scrollToGallery"
        >
          Project Types ↓
        </button>
        <button
          type="button"
          class="border border-primary text-primary px-6 py-3 rounded-s font-semibold text-base hover:bg-primary/5 transition-colors"
          @click="scrollToSection('examples')"
        >
          Examples ↓
        </button>
        <button
          v-for="sec in extensionSections"
          v-show="hasKind(sec.kind)"
          :key="sec.id"
          type="button"
          class="border border-primary text-primary px-6 py-3 rounded-s font-semibold text-base hover:bg-primary/5 transition-colors"
          :data-testid="`hero-${sec.id}`"
          @click="scrollToSection(sec.id)"
        >
          {{ sec.title }} ↓
        </button>
      </div>
    </section>

    <!-- Project Types -->
    <CollapsibleSection
      id="project-types"
      title="Project Types"
      description="Choose the architecture that matches your needs. Each type generates a ready-to-build project."
    >
      <ErrorBanner :error="error" />

      <!-- Loading skeletons -->
      <div v-if="isLoading" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <SkeletonCard v-for="n in 2" :key="n" />
      </div>

      <!-- Gallery cards -->
      <div v-else-if="metadata" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <ProjectTypeCard
          v-for="pt in metadata.projectTypes"
          :key="pt.id"
          :project-type="pt"
        />
      </div>
    </CollapsibleSection>

    <!-- Search across examples, connectors, plugins and client SDKs -->
    <div v-if="examples.length > 0">
      <div class="px-6 md:px-8 max-w-content mx-auto">
        <GallerySearchBar
          :filtered-examples-count="filteredExamples.length"
          :runtimes="runtimes"
          :build-systems="buildSystems"
          :complexities="complexities"
          :integrations="integrations"
          :bpmn-concepts="bpmnConcepts"
          :active-filters="filters"
          @update:query="setQuery"
          @toggle-filter="(category, value) => toggleFilter(category as 'runtime' | 'buildSystem' | 'complexity' | 'integrations' | 'bpmnConcepts', value)"
          @clear-filters="clear"
        />
      </div>

      <div v-if="filteredExamples.length === 0" class="py-8 px-6 md:px-8 max-w-content mx-auto">
        <ExamplesEmptyState :has-active-filters="hasActiveFilters" @clear-filters="clear" />
      </div>

      <CollapsibleSection
        v-if="showSection('example')"
        id="examples"
        title="Examples"
        description="Real-world runnable examples with source code. Download, build, and learn."
        :count="exampleEntries.length"
      >
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <ExampleGalleryCard
            v-for="example in exampleEntries"
            :key="example.id"
            :example="example"
            :download-status="getStatus(example.id ?? '')"
            @download="handleExampleDownload(example.id ?? '')"
            @retry="retry(example.id ?? '')"
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        v-for="sec in visibleExtensionSections"
        :id="sec.id"
        :key="sec.id"
        :title="sec.title"
        :description="sec.description"
        :count="entriesByKind[sec.kind]?.length ?? 0"
      >
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <ExampleGalleryCard
            v-for="example in entriesByKind[sec.kind] ?? []"
            :key="example.id"
            :example="example"
            :download-status="getStatus(example.id ?? '')"
            @download="handleExampleDownload(example.id ?? '')"
            @retry="retry(example.id ?? '')"
          />
        </div>
      </CollapsibleSection>
    </div>
  </div>
</template>
