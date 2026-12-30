import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// These need this folder's own packages and fonts, so they aren't *.test.ts: the site's tests skip them.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: { environment: 'node', include: ['*.check.ts'], testTimeout: 30_000 },
})
