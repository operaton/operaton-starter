import pluginVue from 'eslint-plugin-vue'
import { defineConfig } from 'eslint/config'
import vueTsEslintConfig from '@vue/eslint-config-typescript'
import prettierConfig from '@vue/eslint-config-prettier'

export default defineConfig([
  {
    name: 'app/files-to-lint',
    files: ['**/*.{ts,mts,tsx,vue}']
  },
  {
    name: 'app/files-to-ignore',
    // target/: the Maven build's Vite output (minified bundles); node/: the Node.js the Maven build installs.
    ignores: ['**/dist/**', '**/dist-ssr/**', '**/coverage/**', 'target/**', 'node/**']
  },
  ...pluginVue.configs['flat/essential'],
  ...vueTsEslintConfig(),
  prettierConfig
])
