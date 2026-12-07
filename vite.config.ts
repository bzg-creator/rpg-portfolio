import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' — сборка работает из любой подпапки статического хостинга.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5180,
    strictPort: true,
    // артефакты тестов и исходные наборы не должны будить наблюдатель Vite
    watch: { ignored: ['**/e2e-artifacts/**', '**/asset-packs/**', '**/dist/**', '**/ecc/**', '**/work/**'] },
  },
  // зависимости ищем только от входа сайта: html-файлы в work/ и ecc/ — чужие исходники
  optimizeDeps: { entries: ['index.html'] },
  preview: { port: 4173, strictPort: true },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: { manualChunks: { phaser: ['phaser'] } },
    },
  },
});
