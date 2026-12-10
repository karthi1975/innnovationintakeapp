import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { getDomainReview, listDomainQueue } from '../../../usecases/review/index.ts';
import { getSubmission } from '../../../usecases/submissions/index.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { runSeed } from '../index.ts';
import { SteppedClock } from '../steppedClock.ts';
import { SCENARIOS } from './index.ts';
import { REVIEW_AWAITING, REVIEW_DECIDED_CONDITIONS, REVIEW_DECIDED_DECLINED, REVIEW_FLAGGED, REVIEW_GOVERNANCE, REVIEW_SIGNED, reviewScenario } from './review.ts';

const as = (id: string) => ({ ...PERSONAS.find((p) => p.id === id)!.auth });

async function seeded() {
  const { deps } = await buildTestDeps({ bootstrap: false });
  await runSeed(deps, SCENARIOS);
  const byTitle = async (title: string) => {
    for (const who of ['sam-ortiz', 'jamie-doe']) {
      const hit = (await deps.submissionReader.listByUser(personaOid(who), { limit: 50 })).items.find((i) => i.title === title);
      if (hit) return hit;
    }
    throw new Error(`no seeded request "${title}"`);
  };
  return { deps, byTitle };
}

describe('review seed scenario (T21)', () => {
  it('leaves Security, Compliance and AI each with one awaiting, one signed off and one flagged-request review', async () => {
    const { deps, byTitle } = await seeded();
    const awaiting = await byTitle(REVIEW_AWAITING.title);
    const signed = await byTitle(REVIEW_SIGNED.title);
    const flagged = await byTitle(REVIEW_FLAGGED.title);
    for (const [persona, domain] of [['reviewer-security', 'security'], ['reviewer-compliance', 'compliance'], ['reviewer-ai', 'ai']] as const) {
      const who = as(persona);
      const wait = await listDomainQueue(deps, who, 'innovation', domain, { status: 'awaiting' });
      expect(wait.items.map((i) => i.id), `${domain} awaiting`).toContain(awaiting.id);
      const done = await listDomainQueue(deps, who, 'innovation', domain, { status: 'signedOff' });
      expect(done.items.map((i) => i.id), `${domain} signed off`).toContain(signed.id);
      expect(wait.items.length + done.items.length).toBeGreaterThanOrEqual(3);
      expect([...wait.items, ...done.items].map((i) => i.id)).toContain(flagged.id);
      expect(wait.total).toBe(wait.items.length);
    }
    // Security signed the flagged one; Compliance flagged it and has not signed; AI has not signed.
    expect((await getDomainReview(deps, as('reviewer-security'), flagged.id, 'security')).status).toBe('signedOff');
    const compliance = await getDomainReview(deps, as('reviewer-compliance'), flagged.id, 'compliance');
    expect(compliance.status).toBe('awaiting');
    expect(compliance.flags).toEqual([expect.objectContaining({ status: 'open', domain: 'compliance' })]);
    // Hidden from the submitter while open.
    const sam = await getSubmission(deps, as('sam-ortiz'), flagged.id);
    expect(JSON.stringify(sam)).not.toContain('hosted vendor product');
  });

  it('puts one request at governance, one decided with conditions and one declined', async () => {
    const { deps, byTitle } = await seeded();
    expect((await byTitle(REVIEW_GOVERNANCE.title)).stage).toBe('governance');
    const approved = await byTitle(REVIEW_DECIDED_CONDITIONS.title);
    const declined = await byTitle(REVIEW_DECIDED_DECLINED.title);
    expect([approved.stage, declined.stage]).toEqual(['decided', 'decided']);
    const a = (await deps.submissionReader.load(approved.id))!.answers;
    expect(a['gov.decision']).toBe('approvedWithConditions');
    expect(String(a['gov.conditions'])).toMatch(/Start with one clinic/);
    expect((await deps.submissionReader.load(declined.id))!.answers['gov.decision']).toBe('declined');
    expect((await deps.submissionReader.load((await byTitle(REVIEW_GOVERNANCE.title)).id))!.answers['gov.body']).toBe('eac');
    const view = await getSubmission(deps, as('sam-ortiz'), approved.id);
    expect(view.audience === 'submitter' && view.view.decision?.answers['gov.decision']).toBe('approvedWithConditions');
  });

  it('is safe to run twice', async () => {
    const { deps } = await seeded();
    const count = async () => (await deps.submissionReader.listByStage('innovation', 'domainReview', { limit: 50 })).items.length;
    const before = await count();
    await reviewScenario.run({ deps, clock: new SteppedClock('2026-02-01T00:00:00.000Z', 1000), personas: PERSONAS });
    expect(await count()).toBe(before);
  });
});
