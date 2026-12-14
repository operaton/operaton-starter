<script setup lang="ts">
import type { TreeNode } from '@/utils/fileTreeBuilder'

const props = defineProps<{
  node: TreeNode
  level: number
  selectedPath?: string | null
}>()

const emit = defineEmits<{ select: [node: TreeNode] }>()

function handleSelect() {
  if (!props.node.isDir) {
    emit('select', props.node)
  }
}
</script>

<template>
  <li
    role="treeitem"
    :aria-expanded="node.isDir ? true : undefined"
    :aria-selected="!node.isDir && selectedPath === node.path"
  >
    <span
      v-if="node.isDir"
      class="block py-1 text-[#C5CCE0] whitespace-nowrap"
      :style="{ paddingLeft: `${0.5 + level * 0.75}rem` }"
      >{{ node.name }}/</span
    >
    <button
      v-else
      type="button"
      class="block w-full min-w-max text-left py-1 pr-2 rounded-md whitespace-nowrap min-h-[32px] [@media(pointer:coarse)]:min-h-[40px]"
      :class="
        selectedPath === node.path ? 'bg-primary text-white' : 'text-[#E6EAF5] hover:bg-white/10'
      "
      :style="{ paddingLeft: `${0.5 + level * 0.75}rem` }"
      :aria-current="selectedPath === node.path ? 'true' : undefined"
      @click="handleSelect"
      @keydown.enter.prevent="handleSelect"
    >
      {{ node.name }}
    </button>
    <ul v-if="node.children?.length" role="group" class="list-none m-0 p-0">
      <FileTreeNode
        v-for="child in node.children"
        :key="child.path"
        :node="child"
        :level="level + 1"
        :selected-path="selectedPath"
        @select="emit('select', $event)"
      />
    </ul>
  </li>
</template>
