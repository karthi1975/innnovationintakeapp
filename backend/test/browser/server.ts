// The server behind `npm run test:browser` (ARCH-evidence-desk ADR-E8): the real local API over an in-memory table, the
// sample data and the sample set-up, with the AI switched to "unavailable". No Docker, no key, no call outside this machine.
// It lives under backend/test because lint forbids the frontend from importing the backend.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LlmClient } from '@intake/shared/ports/index';
import { loadLocalConfig } from '../../src/local/config.ts';
import { createLocalControls } from '../../src/local/controls/state.ts';
import { buildLocalRuntime } from '../../src/local/deps.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { createLocalServer, listen } from '../../src/local/server.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';

export const BROWSER_API_PORT = 3101;

export async function startBrowserApi(port: number = BROWSER_API_PORT): Promise<{ stop: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'browser-api-'));
  // The AI client must never be reached: the switch below makes every AI call fail first, and this one fails too.
  const inner: LlmClient = {
    generate: async () => {
      throw new Error('the browser tests make no AI call');
    },
  };
  const controls = createLocalControls();
  controls.set('ai', 'unavailable');
  const rt = buildLocalRuntime(loadLocalConfig({ LOCAL_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8125' }), { controls, table: new MemoryItemTable(), blobRoot: dir, envFile: join(dir, 'no-such.env'), inner });
  await runSeed(rt.deps, undefined, { sampleSetup: true });
  const server = createLocalServer({ deps: rt.deps, port, blobs: rt.blobs, controls });
  await listen(server, port);
  return {
    stop: async () => {
      await rt.scanner.idle();
      await new Promise<void>((r) => server.close(() => r()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

// Run directly (by Playwright's web server): start, say so, and stop on a signal.
if (import.meta.url === `file://${process.argv[1]}`) {
  const api = await startBrowserApi(Number(process.env.BROWSER_API_PORT ?? BROWSER_API_PORT));
  console.log(`browser-test api ready on ${process.env.BROWSER_API_PORT ?? BROWSER_API_PORT}`);
  const stop = () => void api.stop().then(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
