<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { siGithub } from 'simple-icons'
import BrandMark from './BrandMark.vue'

withDefaults(defineProps<{ showSearch?: boolean }>(), { showSearch: false })

const route = useRoute()
const router = useRouter()
const inCatalog = computed(() => route.path.startsWith('/catalog'))
// on the catalog the field mirrors ?q= and stays in sync when other controls change it
const routeQ = computed(() => {
  if (route.path !== '/catalog') return ''
  const q = route.query.q
  return typeof q === 'string' ? q : ''
})
const query = ref(routeQ.value)
watch(routeQ, (q) => (query.value = q))
const examplesActive = computed(() => inCatalog.value && route.query.kind === 'example')
const marketplaceActive = computed(() => inCatalog.value && !examplesActive.value)

const navBase =
  'inline-flex items-center min-h-[40px] px-3 rounded-lg text-sm no-underline transition-colors'
const navActive = 'bg-tint text-primary font-semibold'
const navIdle = 'text-ink font-medium hover:bg-tint hover:text-primary'

async function submitSearch() {
  const q = query.value.trim()
  if (route.path === '/catalog') {
    // keep kind, facets and sort; only q changes
    const next = { ...route.query }
    delete next.q
    await router.push({ path: '/catalog', query: q ? { ...next, q } : next })
    return
  }
  await router.push(q ? { path: '/catalog', query: { q } } : { path: '/catalog' })
}
</script>

<template>
  <header class="bg-white border-b border-line">
    <div
      class="max-w-[1200px] mx-auto px-4 sm:px-6 py-3 min-h-[64px] box-border flex flex-wrap items-center gap-x-6 gap-y-2"
    >
      <RouterLink
        to="/"
        class="order-1 flex items-center gap-2.5 no-underline text-ink hover:text-ink"
        aria-label="Operaton Starter home"
      >
        <BrandMark :size="32" />
        <span class="font-bold text-[18px]"
          >Operaton <span class="font-medium text-muted">Starter</span></span
        >
      </RouterLink>

      <div
        class="order-3 basis-full min-w-0 flex items-center gap-1 overflow-x-auto p-0.5 -m-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:contents"
        data-testid="header-row2"
      >
        <nav aria-label="Main" class="flex flex-none gap-1 md:order-2">
          <RouterLink
            to="/catalog"
            :class="[navBase, marketplaceActive ? navActive : navIdle]"
            :aria-current="marketplaceActive ? 'page' : undefined"
            >Marketplace</RouterLink
          >
          <RouterLink
            :to="{ path: '/catalog', query: { kind: 'example' } }"
            :class="[navBase, examplesActive ? navActive : navIdle]"
            :aria-current="examplesActive ? 'page' : undefined"
            >Examples</RouterLink
          >
          <a
            href="https://docs.operaton.org"
            target="_blank"
            rel="noopener noreferrer"
            :class="[navBase, navIdle]"
            >Docs</a
          >
        </nav>

        <span class="hidden md:block md:order-3 flex-1" aria-hidden="true"></span>

        <form
          v-if="showSearch"
          role="search"
          class="flex-none md:order-4"
          @submit.prevent="submitSearch"
        >
          <label for="header-search" class="sr-only">Search the catalog</label>
          <div
            class="flex items-center gap-2 border border-line-strong rounded-lg px-3 min-h-[40px] bg-white w-56 sm:w-64 focus-within:outline focus-within:outline-2 focus-within:outline-primary"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              class="text-body2 flex-none"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              id="header-search"
              v-model="query"
              type="search"
              placeholder="Search the catalog"
              class="flex-1 min-w-0 border-0 outline-none focus-visible:outline-none bg-transparent text-sm text-ink"
            />
          </div>
        </form>
      </div>

      <div class="order-2 md:order-5 ml-auto md:ml-0 flex items-center gap-1">
        <RouterLink
          to="/configure"
          aria-label="New project"
          class="inline-flex items-center justify-center gap-2 w-10 sm:w-auto sm:px-3.5 border border-line-strong rounded-lg text-sm font-semibold text-ink no-underline min-h-[40px] box-border hover:bg-tint hover:text-primary"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span class="hidden sm:inline">New project</span>
        </RouterLink>
        <a
          href="https://github.com/operaton/operaton-starter"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Operaton Starter on GitHub"
          class="inline-flex items-center justify-center w-10 h-10 rounded-lg text-ink hover:text-primary"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path :d="siGithub.path" />
          </svg>
        </a>
      </div>
    </div>
  </header>
</template>
