import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { PERSONAS, personaOid } from '../personas.ts';
import type { SeedScenario } from './scenario.ts';
import { runSeed } from './index.ts';
import { SCENARIOS } from './scenarios/index.ts';
import { SEED_AGE_DAYS, SteppedClock, seedClockStart } from './steppedClock.ts';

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
    expect(report).toMatchObject({ freshStore: true, personas: PERSONAS.length, scenarios: ['probe'], bootstrap: { published: ['innovation', 'security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement'].map((typeId) => ({ typeId, version: 1 })) } });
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

describe('when the sample data is dated (local CLI: prepare and reset)', () => {
  const NOW = '2026-12-10T12:00:00.000Z';

  it('the CLI start is a fixed number of days before the time it is given', () => {
    expect(SEED_AGE_DAYS).toBe(60);
    expect(seedClockStart(NOW)).toBe('2026-10-11T12:00:00.000Z');
  });

  it('runSeed starts the stepped clock at the start it is given, and at the fixed default when none is given', async () => {
    const reads: string[] = [];
    const probe: SeedScenario = { name: 'probe', run: async (ctx) => void reads.push(ctx.clock.now()) };
    await runSeed((await buildTestDeps({ bootstrap: false })).deps, [probe], { clockStart: seedClockStart(NOW) });
    await runSeed((await buildTestDeps({ bootstrap: false })).deps, [probe]);
    expect(reads).toEqual(['2026-10-11T12:00:00.000Z', '2026-01-05T09:00:00.000Z']);
  });

  it('with every scenario, the oldest seeded request is about two months old and nothing is dated after "now"', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    let last = '';
    const tail: SeedScenario = { name: 'tail', run: async (ctx) => void (last = ctx.clock.now()) };
    await runSeed(deps, [...SCENARIOS, tail], { clockStart: seedClockStart(NOW) });
    expect(last > seedClockStart(NOW) && last < NOW).toBe(true);
    const times = (await Promise.all(['sam-ortiz', 'jamie-doe'].map((id) => deps.submissionReader.listByUser(personaOid(id), { limit: 100 })))).flatMap((page) => page.items.map((i) => i.updatedAt));
    expect(times.length).toBeGreaterThan(20);
    for (const at of times) expect(at >= seedClockStart(NOW) && at < NOW, at).toBe(true);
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
