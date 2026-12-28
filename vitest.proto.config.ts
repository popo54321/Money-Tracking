// The try-out's own checks (proto/tools). They need jsdom, which isn't one of the app's packages:
// npm install --no-save jsdom, then see proto/HANDOVER.md.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify('1.35.2') },
  test: { environment: 'jsdom', include: ['proto/tools/*.test.tsx'], testTimeout: 280000 },
});
