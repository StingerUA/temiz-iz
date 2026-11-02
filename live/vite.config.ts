import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
export default defineConfig({root,plugins:[react()],resolve:{alias:{'@':root}},build:{outDir:'live-dist',emptyOutDir:true,rollupOptions:{input:'live/index.html'}}});
