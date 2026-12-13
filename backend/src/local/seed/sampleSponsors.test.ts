// ARCH-approved-sponsors 3.10 and section 6 ("Seed"): the sample sponsors, the sample contact, and where the seed puts them.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { createDraft, saveAnswers } from '../../usecases/submissions/index.ts';
import { PERSONAS } from '../personas.ts';
import { runSeed } from './index.ts';
import { SAMPLE_INTAKE_CONTACT, SAMPLE_SPONSORS, sampleSponsorAnswer } from './sampleSponsors.ts';
import type { SeedScenario } from './scenario.ts';
import { SCENARIOS } from './scenarios/index.ts';
import { syntheticAnswer } from './scenarios/synthetic.ts';

const ROSTER = [
  ['sample-sponsor-morgan-ellis', 'Morgan Ellis', 'Chief Nursing Officer', 'Nursing Administration', 'morgan.ellis@example.org'],
  ['sample-sponsor-maria-gomez', 'Maria Gomez', 'Director of Nursing Informatics', 'Nursing Informatics', 'm.gomez@example.org'],
  ['sample-sponsor-marcus-lee', 'Marcus Lee', 'Director of Pharmacy', 'Pharmacy', 'marcus.lee@example.org'],
  ['sample-sponsor-priya-raman', 'Priya Raman', 'Chief Data Officer', 'Data Science', 'p.raman@example.org'],
  ['sample-sponsor-daniel-okafor', 'Daniel Okafor', 'Chair of Surgery', 'Surgery', 'd.okafor@example.org'],
  ['sample-sponsor-hannah-berg', 'Hannah Berg', 'Chief Compliance Officer', 'Compliance', 'h.berg@example.org'],
  ['sample-sponsor-riley-chen', 'Riley Chen', 'Vice President, Facilities', 'Facilities', 'riley.chen@example.org'],
] as const;

describe('sample sponsors', () => {
  it('are exactly the seven of the design, all made up, all on example.org', () => {
    expect(SAMPLE_SPONSORS.map((s) => [s.id, s.name, s.title, s.department, s.email])).toEqual(ROSTER.map((r) => [...r]));
    for (const s of SAMPLE_SPONSORS) expect(s.email.endsWith('@example.org'), s.id).toBe(true);
  });

  it('runSeed creates them (marked sample) and the sample contact before any scenario runs; Riley Chen is inactive at the end', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    let seenByScenario: { active: string[]; contact: unknown } | undefined;
    const probe: SeedScenario = {
      name: 'probe',
      run: async (ctx) => {
        seenByScenario = { active: (await ctx.deps.sponsors.list()).filter((s) => s.active).map((s) => s.id), contact: (await ctx.deps.settings.getIntakeContact()).contact };
      },
    };
    await runSeed(deps, [probe]);
    expect(seenByScenario?.active.sort()).toEqual(ROSTER.map((r) => r[0]).sort());
    expect(seenByScenario?.contact).toEqual(SAMPLE_INTAKE_CONTACT);
    expect(SAMPLE_INTAKE_CONTACT).toEqual({ name: 'Intake team (sample)', email: 'intake.team@example.org' });
    const stored = await deps.sponsors.list();
    expect(stored).toHaveLength(7);
    for (const s of stored) expect(s.sample, s.id).toBe(true);
    expect(stored.filter((s) => !s.active).map((s) => s.name)).toEqual(['Riley Chen']);
    expect((await deps.sponsors.history('sample-sponsor-riley-chen')).map((e) => e.kind)).toEqual(['added', 'deactivated']);
  });

  it('a store that already holds sponsors is left alone: nothing is added and Riley Chen is not touched', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    await deps.sponsors.create({ name: 'Riley Chen', email: 'riley.chen@example.org', department: 'Facilities', title: 'VP', active: true, id: 'sample-sponsor-riley-chen' }, { oid: 'o', name: 'n' }, '2026-01-01T00:00:00.000Z');
    await runSeed(deps, []);
    expect(await deps.sponsors.list()).toHaveLength(1);
    expect((await deps.sponsors.get('sample-sponsor-riley-chen'))?.active).toBe(true);
    expect((await deps.settings.getIntakeContact()).contact).toBeNull();
  });

  it('sampleSponsorAnswer is the snapshot the server stores for that sponsor', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    await runSeed(deps, []);
    const sam = PERSONAS.find((p) => p.id === 'sam-ortiz')!.auth;
    const created = await createDraft(deps, sam, { typeId: 'innovation' });
    const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
    const saved = await saveAnswers(deps, sam, id, { viewId: 'round1', answers: { 'strat.sponsor': { ...(sampleSponsorAnswer('maria-gomez') as object), displayName: 'Forged' } }, expectedVersion: created.version });
    const kept = deps.submissionReader.load(id);
    expect((await kept)?.answers['strat.sponsor']).toEqual(sampleSponsorAnswer('maria-gomez'));
    expect(saved.version).toBeGreaterThan(created.version);
  });

  it('every seeded request keeps a sponsor answer that is a list snapshot (none is typed by hand)', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    await runSeed(deps, SCENARIOS);
    const ids = new Set<string>(SAMPLE_SPONSORS.map((s) => s.id));
    let seen = 0;
    for (const p of ['sam-ortiz', 'jamie-doe']) {
      const persona = PERSONAS.find((x) => x.id === p)!.auth;
      for (const item of (await deps.submissionReader.listByUser(persona.oid, { limit: 200 })).items) {
        const sponsor = (await deps.submissionReader.load(item.id))?.answers['strat.sponsor'] as { sponsorId?: string; manual?: boolean } | undefined;
        if (sponsor === undefined) continue;
        seen += 1;
        expect(ids.has(sponsor.sponsorId ?? ''), item.title).toBe(true);
        expect(sponsor.manual, item.title).toBeUndefined();
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('the synthetic answer for an approved-sponsor question is the Morgan Ellis snapshot', () => {
    const q = INNOVATION_DEFINITION.questions.find((x) => x.type === 'approvedSponsor')!;
    expect(syntheticAnswer(q)).toEqual(sampleSponsorAnswer('morgan-ellis'));
  });

  it('no seed or smoke code types a sponsor by hand (no "manual" answer left)', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name) && name !== 'synthetic.ts') files.push(full); // synthetic.ts still fills a plain person question by hand
      }
    };
    walk(join(root, 'seed'));
    files.push(join(root, 'smoke', 'run.ts'));
    for (const f of files) expect(/manual:\s*true/.test(readFileSync(f, 'utf8')), f).toBe(false);
  });
});
