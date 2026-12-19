import { describe, expect, it } from 'vitest';
import { MemoryItemTable } from '../../../test/fakes/memoryItemTable.ts';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { RESET_MARKER_KEY, prepareHostedData } from './startup.ts';
import type { SeedReport } from '../seed/index.ts';

const NOW = '2026-12-18T12:00:00.000Z';

async function world(overrides: { seed?: () => Promise<SeedReport> } = {}) {
  const table = new MemoryItemTable();
  const { deps } = await buildTestDeps({ bootstrap: false, testSponsor: false, table });
  const calls = { ensure: 0, drop: 0, blobs: 0 };
  const run = (resetStamp?: string) =>
    prepareHostedData({
      table,
      deps,
      ensureTable: async () => void (calls.ensure += 1),
      dropTable: async () => {
        calls.drop += 1;
        table.clear();
      },
      clearBlobs: () => void (calls.blobs += 1),
      seedProfile: 'frontDoor',
      itr: { ai: false, checksAi: false, brief: false, insights: false, routingAi: false },
      ...(resetStamp !== undefined ? { resetStamp } : {}),
      now: () => NOW,
      say: () => undefined,
      ...(overrides.seed ? { seed: overrides.seed } : {}),
    });
  return { table, deps, calls, run };
}

const catalogSize = async (deps: Awaited<ReturnType<typeof world>>['deps']): Promise<number> => (await deps.definitions.listCatalog()).length;

describe('prepareHostedData', () => {
  it('seeds an empty table once; a second start adds nothing', async () => {
    const w = await world();
    const first = await w.run();
    expect(first.reset).toBe(false);
    expect(first.report.freshStore).toBe(true);
    expect(first.report.scenarios.length).toBeGreaterThan(0);
    const size = await catalogSize(w.deps);
    expect(size).toBeGreaterThan(0);
    const second = await w.run();
    expect(second.report.freshStore).toBe(false);
    expect(second.report.scenarios).toEqual([]);
    expect(await catalogSize(w.deps)).toBe(size);
    expect(w.calls.drop).toBe(0);
    expect(await w.table.get(RESET_MARKER_KEY)).toBeNull();
  });

  it('a reset stamp that differs from the marker resets once and writes the marker last', async () => {
    const w = await world();
    await w.run('stamp-1');
    expect(w.calls).toMatchObject({ drop: 1, blobs: 1 });
    expect((await w.table.get(RESET_MARKER_KEY))?.['stamp']).toBe('stamp-1');
    const again = await w.run('stamp-1');
    expect(again.reset).toBe(false);
    expect(w.calls.drop).toBe(1);
    const changed = await w.run('stamp-2');
    expect(changed.reset).toBe(true);
    expect(changed.report.freshStore).toBe(true);
    expect(w.calls.drop).toBe(2);
    expect((await w.table.get(RESET_MARKER_KEY))?.['stamp']).toBe('stamp-2');
  });

  it('with no stamp set an existing marker changes nothing', async () => {
    const w = await world();
    await w.run('stamp-1');
    const r = await w.run();
    expect(r.reset).toBe(false);
    expect((await w.table.get(RESET_MARKER_KEY))?.['stamp']).toBe('stamp-1');
  });

  it('a reset that fails before the marker runs again on the next start', async () => {
    let failOnce = true;
    const real = await world();
    const w = await world({
      seed: async () => {
        if (failOnce) {
          failOnce = false;
          throw new Error('seed failed');
        }
        const { runSeed } = await import('../seed/index.ts');
        return runSeed(real.deps);
      },
    });
    await expect(w.run('stamp-1')).rejects.toThrow('seed failed');
    expect(await w.table.get(RESET_MARKER_KEY)).toBeNull();
    const retry = await w.run('stamp-1');
    expect(retry.reset).toBe(true);
    expect(w.calls.drop).toBe(2);
    expect(await w.table.get(RESET_MARKER_KEY)).not.toBeNull();
  });
});
