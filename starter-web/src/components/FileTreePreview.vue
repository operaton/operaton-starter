<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ProjectConfig, TemplateManifestEntry } from '@/generated/types'
import { buildFileTree, type TreeNode } from '@/utils/fileTreeBuilder'
import FileTreeNode from './FileTreeNode.vue'
import FileContentPane from './FileContentPane.vue'

const props = defineProps<{
  manifest: TemplateManifestEntry[]
  config: ProjectConfig
  /** Metadata (and so the manifest) is still loading. */
  loading?: boolean
}>()

const tree = computed(() => buildFileTree(props.manifest, props.config))
const selectedFile = ref<TreeNode | null>(null)

const BUILD_FILES = ['pom.xml', 'build.gradle', 'build.gradle.kts']
// True once the user clicked a file themselves; then their choice is never replaced.
const userPicked = ref(false)

function handleSelect(node: TreeNode) {
  selectedFile.value = node
  userPicked.value = true
}

function flatPaths(nodes: TreeNode[]): string[] {
  return nodes.flatMap((n) => (n.isDir ? flatPaths(n.children ?? []) : [n.path]))
}

const fileCount = computed(() => flatPaths(tree.value).length)

watch(
  () => props.manifest,
  () => {
    selectedFile.value = null
    userPicked.value = false
  }
)

// Keep the selection valid, and preselect the build file until the user picks another file.
watch(
  tree,
  (newTree) => {
    if (selectedFile.value && !flatPaths(newTree).includes(selectedFile.value.path)) {
      selectedFile.value = null
      userPicked.value = false
    }
    if (!userPicked.value) {
      const root = newTree.find((n) => !n.isDir && BUILD_FILES.includes(n.name))
      if (root) selectedFile.value = root
    }
  },
  { immediate: true }
)
</script>

<template>
  <section
    aria-label="File structure preview"
    :aria-busy="loading ? 'true' : 'false'"
    class="bg-ink text-[#E6EAF5] rounded-[14px] overflow-hidden flex flex-col min-w-0 min-[1100px]:max-h-[calc(100vh-10rem)]"
  >
    <div class="flex flex-wrap items-center gap-1 px-3 py-2.5 border-b border-[#22305A]">
      <h2 class="m-0 px-2 text-[13px] font-normal text-[#B4BEDA] font-mono break-all">
        {{ config.artifactId }}/
      </h2>
      <span class="flex-1" />
      <span class="text-xs text-[#B4BEDA]"
        >{{ fileCount }} {{ fileCount === 1 ? 'file' : 'files' }}</span
      >
    </div>
    <div class="flex flex-wrap flex-1 min-w-0 min-[1100px]:min-h-0 min-[1100px]:overflow-auto">
      <!-- File tree -->
      <div
        class="flex-[1_1_240px] min-w-[200px] sm:max-w-[320px] max-h-[70vh] min-[1100px]:max-h-none overflow-auto p-2 border-r border-[#22305A] font-mono text-[13px]"
      >
        <div v-if="loading" class="space-y-2 p-2" aria-hidden="true">
          <div v-for="i in 6" :key="i" class="h-4 rounded bg-white/10 animate-pulse" />
        </div>
        <p v-else-if="!tree.length" class="m-0 p-2 text-[#B4BEDA] font-sans text-sm">
          No files for this selection. Pick another project type.
        </p>
        <ul v-else role="tree" aria-label="Project files" class="list-none m-0 p-0">
          <FileTreeNode
            v-for="node in tree"
            :key="node.path"
            :node="node"
            :level="0"
            :selected-path="selectedFile?.path ?? null"
            @select="handleSelect"
          />
        </ul>
      </div>
      <!-- Content pane — live region persists so screen readers announce content changes -->
      <div aria-live="polite" class="flex-[1_1_300px] min-w-0 flex flex-col">
        <FileContentPane v-if="selectedFile" :node="selectedFile" :config="config" />
        <p v-else-if="tree.length" class="m-0 p-4 text-sm text-[#B4BEDA]">
          Select a file to preview its contents.
        </p>
      </div>
    </div>
  </section>
</template>
