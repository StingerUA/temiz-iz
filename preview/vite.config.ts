import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
export default defineConfig({
  root: projectRoot,
  plugins: [react()],
  resolve: { alias: { '@': projectRoot } },
  build: {
    outDir: 'preview-dist',
    emptyOutDir: true,
    rollupOptions: {
      input: 'preview/index.html',
    },
  },
});
