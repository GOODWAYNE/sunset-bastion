import { defineConfig } from 'vite';

// base: './' — чтобы игра работала из любой папки, в том числе на GitHub Pages
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 5000, // физика Rapier — один большой файл, грузится отдельно
  },
});
