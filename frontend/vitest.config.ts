import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Tests run against the mock platform, exactly like `vite --mode local`.
    alias: { '@platform': `${src}/platform/mock/index.ts`, '@': src },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    // Measured with 4 workers on 2 processors: the longest test took 6.0 s and the longest single wait 1.2 s (the old limits were 5 s and
    // 1 s). A wait may take 10 s (vitest.setup.ts) and a test 30 s, five times the longest. Neither slows a passing test.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
