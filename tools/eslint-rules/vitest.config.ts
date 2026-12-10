import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // Run from the repo root so ESLint's cwd (and the repo-relative paths the rules compute) match CI.
  root: fileURLToPath(new URL('../..', import.meta.url)),
  test: {
    environment: 'node',
    include: ['tools/**/*.test.ts'],
    testTimeout: 30_000,
  },
});
