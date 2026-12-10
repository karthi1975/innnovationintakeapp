import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { PERSONAS } from '../personas.ts';
import type { SeedScenario } from './scenario.ts';
import { runSeed } from './index.ts';
import { SteppedClock } from './steppedClock.ts';

describe('seed runner', () => {
  it('bootstraps the definitions, checks the personas, and runs scenarios into an empty store', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    const seen: string[] = [];
    const scenario: SeedScenario = {
      name: 'probe',
      run: async (ctx) => {
        seen.push(`${ctx.personas.length} personas`);
        expect((await ctx.deps.definitions.getPublished('innovation'))?.version).toBe(1);
        expect(ctx.clock.now() < ctx.clock.now()).toBe(true);
      },
    };
    const report = await runSeed(deps, [scenario]);
    expect(report).toMatchObject({ freshStore: true, personas: PERSONAS.length, scenarios: ['probe'], bootstrap: { published: [{ typeId: 'innovation', version: 1 }] } });
    expect(seen).toEqual([`${PERSONAS.length} personas`]);
  });

  it('a second run changes nothing and runs no scenarios', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    let runs = 0;
    const scenario: SeedScenario = { name: 'once', run: async () => void (runs += 1) };
    await runSeed(deps, [scenario]);
    const again = await runSeed(deps, [scenario]);
    expect(again).toMatchObject({ freshStore: false, scenarios: [], bootstrap: { catalogCreated: [], published: [] } });
    expect(runs).toBe(1);
    expect(await deps.definitions.listVersions('innovation')).toEqual([1]);
  });

  it('the stepped clock moves forward on every read', () => {
    const c = new SteppedClock('2026-01-01T00:00:00.000Z', 500);
    expect([c.now(), c.now(), c.now()]).toEqual(['2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.500Z', '2026-01-01T00:00:01.000Z']);
  });
});

describe('sample definition draft (T15)', () => {
  it('leaves one open Innovation draft with two small changes, once, and never touches the published version', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    const first = await runSeed(deps, []);
    expect(first.sampleDraftCreated).toBe(true);
    const draft = (await deps.definitionStore.getDraft('innovation'))!;
    expect(draft).toMatchObject({ dirty: true, basedOnVersion: 1, updatedBy: 'Ada Park' });
    expect(Object.keys(draft.entityRevs ?? {}).sort()).toEqual(['question:basics.title', 'question:sec.auditability']);
    const published = (await deps.definitions.getPublished('innovation'))!;
    expect(published.questions.find((q) => q.id === 'sec.auditability')?.visibleWhen).toBeUndefined();
    expect(draft.body.questions.find((q) => q.id === 'sec.auditability')?.visibleWhen).toMatchObject({ isTrue: { answer: 'basics.involvesPHI' } });
    expect(await deps.definitions.listVersions('innovation')).toEqual([1]);
    const revision = draft.revision;
    const again = await runSeed(deps, []);
    expect(again.sampleDraftCreated).toBe(false);
    expect((await deps.definitionStore.getDraft('innovation'))!.revision).toBe(revision);
  });
});
