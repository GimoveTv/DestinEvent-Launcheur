import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

/** Les scripts dans la page ne servent qu'au rechargement à chaud : interdits une fois compilé. */
const pageStricte = {
  name: 'page-stricte', apply: 'build' as const,
  transformIndexHtml: (h: string): string => h.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'").replace(' ws://localhost:*', '')
}

export default defineConfig({
  main: { build: { rollupOptions: { input: 'src/main/index.ts' } } },
  // Un preload isolé (sandbox) doit être en CommonJS.
  preload: { build: { rollupOptions: { input: ['src/preload/index.ts', 'src/preload/panel.ts'], output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: { root: 'src/renderer', plugins: [react(), pageStricte], build: { rollupOptions: { input: 'src/renderer/index.html' } } }
})