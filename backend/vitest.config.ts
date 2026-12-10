import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // No unit test may reach anything but this machine (see test/setup/noNetwork.ts).
    setupFiles: ['test/setup/noNetwork.ts'],
    include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
