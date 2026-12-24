import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // No unit test may reach anything but this machine (see test/setup/noNetwork.ts).
    setupFiles: ['test/setup/noNetwork.ts'],
    // On a slow computer (4 workers on 2 processors) the sign-in gate test with its 30 slow password checks took 4.2 s of the 5 s default.
    // A test that passes is not slowed. The database run in CI already uses the same 30 s.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
