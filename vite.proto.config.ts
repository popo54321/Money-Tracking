// Builds the try-out (proto/) into dist-proto/. The released app is built by vite.config.ts and never includes it.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import pkg from './package.json' with { type: 'json' };

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  root: at('./proto'),
  publicDir: at('./public'),
  plugins: [react()],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: at('./dist-proto'), emptyOutDir: true, target: 'es2020', chunkSizeWarningLimit: 900 },
});
