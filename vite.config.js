import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: 'public',
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/ws': {
        target: 'ws://127.0.0.1:8787',
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        teacher: resolve(__dirname, 'teacher.html'),
        display: resolve(__dirname, 'display.html'),
        play: resolve(__dirname, 'play.html'),
        ranking: resolve(__dirname, 'ranking.html'), // [랭킹]
      },
      output: {
        manualChunks: {
          three: ['three'],
          postfx: ['postprocessing'],
        },
      },
    },
  },
});
