import { defineConfig } from 'vitest/config';
import { productSite } from './site/plugin.ts';

// VITE_POLL=1 in the dev container: file events do not cross the Windows bind mount.
export default defineConfig({
  // D-0003: the playground is /play/; the front page, docs and examples around it are generated from the sources.
  plugins: [productSite()],
  server: {
    port: 5173,
    watch: process.env['VITE_POLL'] ? { usePolling: true, interval: 300 } : {},
    proxy: { '/api': `http://localhost:${process.env['API_PORT'] ?? '5174'}` },
  },
  // three.js is one lazily loaded chunk (~620 kB) used only by the 3D view.
  build: { chunkSizeWarningLimit: 700 },
  test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'site/**/*.test.ts'] },
});
