<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import AppFooter from '@/components/AppFooter.vue'

const route = useRoute()
</script>

<template>
  <div class="min-h-screen flex flex-col bg-page">
    <AppHeader :show-search="route.meta.headerSearch === true" />
    <main id="main-content" class="flex-1">
      <RouterView />
    </main>
    <AppFooter />
  </div>
</template>
