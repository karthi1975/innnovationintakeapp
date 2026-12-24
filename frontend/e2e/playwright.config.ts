import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// ARCH-evidence-desk ADR-E8. The Chrome already installed is used (nothing is downloaded). Two servers of its own, on ports that
// `npm run local` does not use: the real API over an in-memory table with sample data and the AI unavailable, and Vite in mock mode.
// No retries: a test that fails sometimes is a failing test.
const frontendDir = fileURLToPath(new URL('..', import.meta.url));
const API_PORT = 3101;
const WEB_PORT = 5174;

export const E2E_WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  outputDir: './.artifacts/test-results',
  use: {
    baseURL: E2E_WEB_URL,
    channel: 'chrome',
    headless: true,
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
  },
  webServer: [
    {
      command: 'node --import tsx ../backend/test/browser/server.ts',
      cwd: frontendDir,
      env: { BROWSER_API_PORT: String(API_PORT) },
      url: `http://127.0.0.1:${API_PORT}/api/local/personas`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite --config e2e/vite.e2e.config.ts --mode mock --port ${WEB_PORT}`,
      cwd: frontendDir,
      url: E2E_WEB_URL,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
