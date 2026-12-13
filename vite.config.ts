import { defineConfig } from 'vite';
// Modified for relative-path GitHub Pages deployments.
export default defineConfig({ base: './', build: { target: 'es2022' } });
