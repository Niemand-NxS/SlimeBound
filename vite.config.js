import { defineConfig } from 'vite';

// base './' damit der Build auch unter GitHub Pages (Unterpfad) läuft
export default defineConfig({
  base: './',
  build: { outDir: 'dist', sourcemap: false },
});
