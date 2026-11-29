import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 6000,
    sourcemap: false,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true, // Preview-Host (e2b.app) muss zugelassen werden
  },
})
