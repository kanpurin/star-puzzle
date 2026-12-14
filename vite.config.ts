import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
// Modified for relative-path GitHub Pages deployments.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
        solver: fileURLToPath(new URL('./solver.html', import.meta.url)),
      },
    },
  },
});
