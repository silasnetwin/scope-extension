import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

const src = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  resolve: { alias: { '@': src } },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    copyPublicDir: false,
    target: 'chrome116',
    lib: {
      entry: fileURLToPath(new URL('./src/capture/content-script.ts', import.meta.url)),
      formats: ['iife'],
      name: 'ScopeContent',
      fileName: () => 'content.js',
    },
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});
