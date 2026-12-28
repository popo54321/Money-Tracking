// Builds the try-out (proto/) into dist-proto/. The released app is built by vite.config.ts and never includes it.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import pkg from './package.json' with { type: 'json' };

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  root: at('./proto'),
  publicDir: at('./public'),
  plugins: [
    react(),
    // a plain script and stylesheet: they load in the strictest viewers too
    {
      name: 'plain-tags',
      enforce: 'post',
      transformIndexHtml: (html: string) => html.replace(/ type="module" crossorigin/g, ' defer').replace(/ crossorigin/g, ''),
    },
  ],
  base: './',
  // the try-out never talks to the real family sharing service
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    'import.meta.env.VITE_SYNC_URL': JSON.stringify('https://example.invalid'),
  },
  build: {
    outDir: at('./dist-proto'),
    emptyOutDir: true,
    target: 'es2020',
    modulePreload: false,
    chunkSizeWarningLimit: 3000,
    // one file with a plain name, so publishing a new try-out replaces the old files
    rolldownOptions: {
      output: { format: 'iife', codeSplitting: false, entryFileNames: 'assets/app.js', assetFileNames: 'assets/[name][extname]' },
    },
  },
});
