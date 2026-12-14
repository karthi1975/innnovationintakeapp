import type { AddressInfo } from 'node:net';
import type { LocalStatusDto } from '@intake/shared/api/localControls';
import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { ROUTE_MANIFEST } from '../../http/routes.manifest.ts';
import { RESET_SWITCHES_NOTE } from '../cli.ts';
import { runSeed } from '../seed/index.ts';
import { createLocalServer, listen } from '../server.ts';

async function withServer<T>(options: { aiKeyFound?: boolean; seed?: boolean }, run: (call: (persona?: string) => Promise<{ status: number; text: string }>) => Promise<T>): Promise<T> {
  const { deps } = await buildTestDeps({ bootstrap: false });
  await runSeed(deps, [], options.seed ? { sampleSetup: true } : {});
  const server = createLocalServer({ deps, port: 0, ...(options.aiKeyFound !== undefined ? { aiKeyFound: options.aiKeyFound } : {}) });
  await listen(server, 0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    return await run(async (persona) => {
      const res = await fetch(`${base}/api/local/status`, { headers: persona ? { 'X-Local-Persona': persona } : {} });
      return { status: res.status, text: await res.text() };
    });
  } finally {
    await new Promise((r) => server.close(r));
  }
}

describe('GET /api/local/status (the read-only lines on the controls page)', () => {
  it('needs a person, and says only yes or no about the AI key and whether the sample set-up is on', async () => {
    await withServer({ aiKeyFound: true, seed: true }, async (call) => {
      expect((await call()).status).toBe(401);
      const res = await call('sam-ortiz');
      expect(res.status).toBe(200);
      const body = JSON.parse(res.text) as LocalStatusDto;
      expect(body).toEqual({ aiKeyFound: true, sampleSetup: true, sampleSetupVersion: 2 });
    });
  });

  it('reports the key as not found and the sample set-up as off when neither is there', async () => {
    await withServer({}, async (call) => {
      expect(JSON.parse((await call('sam-ortiz')).text)).toEqual({ aiKeyFound: false, sampleSetup: false });
    });
  });

  it('is local-only: not in the route manifest', () => {
    expect(ROUTE_MANIFEST.some((r) => r.path.startsWith('/api/local/'))).toBe(false);
  });
});

describe('a data reset and the switches', () => {
  it('the reset command tells the tester to press "Turn all off" or restart, since the switches live in the running server', () => {
    expect(RESET_SWITCHES_NOTE).toBe('If the app is running, reload the page to see the new questions. The test switches are kept by the running server: press Turn all off in the test controls, or restart it.');
  });
});
