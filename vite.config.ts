import { defineConfig } from 'vitest/config';

// The build is the playground the desktop app opens (desktop/src-tauri: frontendDist ../../dist, url play/).
// The public site is its own repository, floorscript-web (D-0011).
// VITE_POLL=1 in the dev container: file events do not cross the Windows bind mount.
export default defineConfig({
  appType: 'mpa',
  server: {
    port: 5173,
    watch: process.env['VITE_POLL'] ? { usePolling: true, interval: 300 } : {},
    proxy: { '/api': `http://localhost:${process.env['API_PORT'] ?? '5174'}` },
  },
  // Imported lazily on Start call: without this, Vite finds it mid-session, re-bundles and the import fails with a 504.
  optimizeDeps: { include: ['@elevenlabs/client'] },
  // three.js is one lazily loaded chunk (~620 kB) used only by the 3D view.
  build: { chunkSizeWarningLimit: 700, rolldownOptions: { input: { play: 'play/index.html', voice: 'voice/index.html' } } },
  test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
});
