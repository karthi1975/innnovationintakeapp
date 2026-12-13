import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LlmClient } from '@intake/shared/ports/index';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryItemTable } from '../../../test/fakes/memoryItemTable.ts';
import { loadLocalConfig } from '../config.ts';
import { createLocalControls } from '../controls/state.ts';
import { buildLocalRuntime } from '../deps.ts';
import { PERSONAS } from '../personas.ts';
import { runSeed } from '../seed/index.ts';
import { createLocalServer, listen } from '../server.ts';
import { SmokeFailure } from './http.ts';
import { runSmoke } from './run.ts';

const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  while (cleanup.length > 0) await cleanup.pop()!();
});

/** A local server over an in-memory table with the seed and the sample set-up, as `npm run local` leaves it. */
async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'local-smoke-'));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  // The real AI client must never be reached: the smoke test uses only the Unavailable switch.
  const generate = vi.fn(async () => {
    throw new Error('the inner AI client must not be reached');
  });
  const inner: LlmClient = { generate };
  const controls = createLocalControls();
  const rt = buildLocalRuntime(loadLocalConfig({ LOCAL_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8125' }), { controls, table: new MemoryItemTable(), blobRoot: dir, envFile: join(dir, 'no-such.env'), inner });
  await runSeed(rt.deps, undefined, { sampleSetup: true });
  const server = createLocalServer({ deps: rt.deps, port: 0, blobs: rt.blobs, controls });
  await listen(server, 0);
  cleanup.push(async () => {
    await rt.scanner.idle();
    await new Promise<void>((r) => server.close(() => r()));
  });
  return { rt, controls, generate, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

describe('the smoke test over HTTP (ARCH-local-mock L08)', () => {
  it(
    'walks the main path, adds one request, makes no AI call, never resets data and puts every switch back',
    async () => {
      const w = await start();
      // Switches left in awkward positions by an earlier tester: they are set for the run and put back.
      w.controls.set('uploads', 'off');
      w.controls.set('virusCheck', 'slow');
      w.controls.set('scoring', 'off');
      const sam = PERSONAS.find((p) => p.id === 'sam-ortiz')!.auth.oid;
      const before = (await w.rt.deps.submissionReader.listByUser(sam, { limit: 100 })).items.length;
      const lines: string[] = [];
      const report = await runSmoke({ base: w.base, log: (l) => lines.push(l), now: () => new Date('2026-12-12T09:08:07.000Z') });

      expect(report.passed).toBe(report.total);
      expect(report.total).toBeGreaterThanOrEqual(15);
      expect(report.title).toBe('Smoke test 09:08:07');
      expect(report.reference).toMatch(/^INN-/);
      expect(lines.at(-1)).toMatch(/^Smoke test passed: \d+ steps? in [\d.]+ s\. Added one request "Smoke test 09:08:07"/);
      expect(w.generate).not.toHaveBeenCalled();
      expect(w.controls.snapshot().switches).toEqual({ ai: 'normal', virusCheck: 'slow', uploads: 'off', scoring: 'off', directory: 'up', sponsorPicker: 'approvedList' });

      const after = (await w.rt.deps.submissionReader.listByUser(sam, { limit: 100 })).items;
      expect(after.length).toBe(before + 1);
      expect(after.filter((i) => i.title === 'Smoke test 09:08:07')).toHaveLength(1);
      // Nothing was reset: the sample set-up is still the published version, and the seeded requests are still there.
      expect((await w.rt.deps.definitions.getPublished('innovation'))!.version).toBe(2);
      expect(after.some((i) => i.title === 'Voice notes for nursing shift handoff')).toBe(true);
    },
    90_000,
  );

  it('stops at the first failure and names the step in plain words, and still puts the switches back', async () => {
    // A server that lets anyone in: the very first step ("nobody gets in") must fail, and nothing else may run.
    const calls: string[] = [];
    const server = createServer((req, res) => {
      calls.push(`${req.method} ${req.url}`);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    cleanup.push(() => new Promise<void>((r) => server.close(() => r())));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const lines: string[] = [];
    const error = await runSmoke({ base, log: (l) => lines.push(l) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SmokeFailure);
    expect((error as SmokeFailure).message).toBe('Smoke test stopped at "Nobody who has not chosen a person gets in (401)": Asking who I am with no person chosen should have answered 401, but it answered HTTP 200.');
    expect(lines).toEqual(['FAIL Nobody who has not chosen a person gets in (401)']);
    expect(calls).toEqual(['GET /api/me']);
  });

  it('fails at the first step, in words, when nothing is listening at the address', async () => {
    const error = await runSmoke({ base: 'http://127.0.0.1:1' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/Nobody who has not chosen a person gets in/);
  });
});
