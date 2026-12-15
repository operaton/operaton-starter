import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The Maven build injects VITE_APP_VERSION; for `npm run dev` take it from the parent version in
// this module's POM (the first <version> element: the module inherits its version from the parent).
if (!process.env.VITE_APP_VERSION) {
  const pom = readFileSync(fileURLToPath(new URL('./pom.xml', import.meta.url)), 'utf8')
  const match = /<version>([^<]+)<\/version>/.exec(pom)
  if (!match?.[1]) throw new Error('Cannot determine the app version from starter-web/pom.xml')
  process.env.VITE_APP_VERSION = match[1]
}

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  build: {
    // Packaged into the starter-web JAR, which starter-server depends on (served from classpath:/static)
    outDir: 'target/classes/static',
    emptyOutDir: true
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8080'
    }
  }
})
