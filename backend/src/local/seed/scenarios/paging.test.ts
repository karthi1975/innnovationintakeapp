import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { runSeed } from '../index.ts';
import { SteppedClock } from '../steppedClock.ts';
import { SCENARIOS } from './index.ts';
import { PAGING_IDEAS, pagingScenario } from './paging.ts';

async function seeded() {
  const { deps } = await buildTestDeps({ bootstrap: false });
  await runSeed(deps, SCENARIOS);
  return deps;
}

describe('paging seed scenario (D-52: enough requests to need a second page)', () => {
  it('gives sam at least 14 requests across stages, and the Innovation triage queue at least 30', async () => {
    const deps = await seeded();
    const mine = await deps.submissionReader.listByUser(personaOid('sam-ortiz'), { limit: 200 });
    expect(mine.items.length).toBeGreaterThanOrEqual(14);
    expect(await deps.submissionReader.countByUser(personaOid('sam-ortiz'))).toBe(mine.items.length);
    const stages = new Set(mine.items.map((i) => i.stage));
    for (const stage of ['draft', 'triage', 'moreInfo', 'assessment', 'domainReview', 'withdrawn', 'disqualified']) expect(stages.has(stage), stage).toBe(true);
    const triage = await deps.submissionReader.countByStage('innovation', 'triage');
    expect(triage).toBeGreaterThanOrEqual(30);
    let reached = 0;
    let cursor: string | undefined;
    do {
      const page = await deps.submissionReader.listByStage('innovation', 'triage', { limit: 50, ...(cursor ? { cursor } : {}) });
      reached += page.items.length;
      cursor = page.cursor;
    } while (cursor);
    expect(reached).toBe(triage);
  });

  it('is made up: titles are unique, and no answer holds an email address or a long number', async () => {
    const titles = PAGING_IDEAS.map((i) => i.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles.length).toBeGreaterThanOrEqual(27);
    const deps = await seeded();
    for (const who of ['sam-ortiz', 'jamie-doe']) {
      for (const item of (await deps.submissionReader.listByUser(personaOid(who), { limit: 200 })).items) {
        const agg = (await deps.submissionReader.load(item.id))!;
        // A sponsor snapshot carries the made-up example.org address of a sample sponsor; any other address would be a leak.
        for (const v of Object.values(agg.answers)) expect(JSON.stringify(v).replaceAll('@example.org', '')).not.toMatch(/@|\d{7,}/);
      }
    }
  });

  it('is idempotent: running it again adds nothing', async () => {
    const deps = await seeded();
    const count = async (): Promise<number[]> => [
      await deps.submissionReader.countByUser(personaOid('sam-ortiz')),
      await deps.submissionReader.countByUser(personaOid('jamie-doe')),
      await deps.submissionReader.countByStage('innovation', 'triage'),
    ];
    const before = await count();
    await pagingScenario.run({ deps, clock: new SteppedClock('2026-02-01T00:00:00.000Z'), personas: PERSONAS });
    await runSeed(deps, SCENARIOS);
    expect(await count()).toEqual(before);
  });
});
