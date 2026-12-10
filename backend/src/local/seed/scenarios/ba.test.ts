import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { getWorkspaceView, getRoutingPreview } from '../../../usecases/workspace/index.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { runSeed } from '../index.ts';
import { SCENARIOS } from './index.ts';
import { BA_ASSESSMENT, BA_DOMAIN_REVIEW, BA_TRIAGE_ASSIGNED, BA_TRIAGE_UNASSIGNED, baScenario } from './ba.ts';

const bea = { ...PERSONAS.find((p) => p.id === 'bea-lin')!.auth };

async function seeded() {
  const { deps } = await buildTestDeps({ bootstrap: false });
  await runSeed(deps, SCENARIOS);
  const byTitle = async (title: string) => {
    for (const who of ['sam-ortiz', 'jamie-doe']) {
      const hit = (await deps.submissionReader.listByUser(personaOid(who))).items.find((i) => i.title === title);
      if (hit) return hit;
    }
    throw new Error(`no seeded request "${title}"`);
  };
  return { deps, byTitle };
}

describe('BA seed scenario', () => {
  it('seeds two requests in triage for Bea: one unassigned, one assigned to her', async () => {
    const { deps, byTitle } = await seeded();
    const un = await byTitle(BA_TRIAGE_UNASSIGNED.title);
    const mine = await byTitle(BA_TRIAGE_ASSIGNED.title);
    expect([un.stage, mine.stage]).toEqual(['triage', 'triage']);
    expect((await deps.submissionReader.load(un.id))!.assignee).toBeUndefined();
    expect((await deps.submissionReader.load(mine.id))!.assignee?.oid).toBe(bea.oid);
  });

  it('seeds a request in assessment with BA answers and a carried-forward value waiting for confirmation', async () => {
    const { deps, byTitle } = await seeded();
    const hit = await byTitle(BA_ASSESSMENT.title);
    expect(hit.stage).toBe('assessment');
    const w = await getWorkspaceView(deps, bea, hit.id);
    expect(w.carried.find((c) => c.targetId === 'risk.aiReliance')).toMatchObject({ status: 'suggested' });
    expect(w.carried.find((c) => c.targetId === 'fact.usesAI')).toMatchObject({ status: 'confirmed' });
    expect(Object.keys((await deps.submissionReader.load(hit.id))!.answers).length).toBeGreaterThan(10);
  });

  it('seeds a request with routing confirmed and review opened for exactly two domains', async () => {
    const { deps, byTitle } = await seeded();
    const hit = await byTitle(BA_DOMAIN_REVIEW.title);
    expect(hit.stage).toBe('domainReview');
    const stored = (await deps.submissionReader.load(hit.id))!;
    expect(stored.domainReviews.map((r) => r.domain).sort()).toEqual(['projectManagement', 'security']);
    const p = await getRoutingPreview(deps, bea, hit.id);
    expect(p.confirmation.state).toBe('confirmed');
  });

  it('is safe to run twice, and the submitter scenario still works beside it', async () => {
    const { deps } = await seeded();
    const before = (await deps.submissionReader.listByStage('innovation', 'triage')).items.length;
    await baScenario.run({ deps, clock: new (await import('../steppedClock.ts')).SteppedClock('2026-02-01T00:00:00.000Z', 1000), personas: PERSONAS });
    expect((await deps.submissionReader.listByStage('innovation', 'triage')).items.length).toBe(before);
    expect((await deps.submissionReader.listByUser(personaOid('sam-ortiz'))).items.map((i) => i.title)).toContain('Discharge-day reminder texts');
  });
});
