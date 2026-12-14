<script setup lang="ts">
const rawVersion = import.meta.env.VITE_APP_VERSION as string | undefined
const version = rawVersion ? rawVersion.replace(/-.*$/, '') : ''
const label = version ? `Operaton Starter ${version}` : 'Operaton Starter'
const link = 'text-primary hover:text-primary-dark underline-offset-2 hover:underline'
</script>

<template>
  <footer class="border-t border-line bg-white">
    <div
      class="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-wrap justify-between gap-4 text-sm text-muted"
    >
      <span data-testid="footer-label"
        >{{ label }} · Apache 2.0 · Logos are trademarks of their owners</span
      >
      <nav aria-label="Footer" class="flex flex-wrap gap-x-5 gap-y-2">
        <a href="https://operaton.org" target="_blank" rel="noopener noreferrer" :class="link"
          >operaton.org</a
        >
        <a href="https://docs.operaton.org" target="_blank" rel="noopener noreferrer" :class="link"
          >Docs</a
        >
        <a
          href="https://github.com/operaton/operaton-starter"
          target="_blank"
          rel="noopener noreferrer"
          :class="link"
          >GitHub</a
        >
      </nav>
    </div>
  </footer>
</template>
