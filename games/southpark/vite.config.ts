import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // The repo root PostCSS config is for the Next.js app. An inline config
  // stops Vite from walking up and loading it.
  css: {
    postcss: {
      plugins: []
    }
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 2000
  },
  server: {
    host: '127.0.0.1',
    port: 5173
  }
});
