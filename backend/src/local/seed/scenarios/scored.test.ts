import { describe, expect, it } from 'vitest';
import { apiFor } from '../../../../test/helpers/api.ts';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { runSeed } from '../index.ts';
import { SteppedClock } from '../steppedClock.ts';
import { SCENARIOS } from './index.ts';
import { BA_TRIAGE_UNASSIGNED } from './ba.ts';
import { PAGING_ASSIGNED } from './paging.ts';
import { REVIEW_AWAITING, REVIEW_DECIDED_CONDITIONS, REVIEW_GOVERNANCE } from './review.ts';

// The seed has no model, so this scenario writes the drafts a finished job leaves and confirms some of them through the real
// use-cases. Everything is read back through the real routes as the people who may see it.
describe('scored seed scenario (T23)', () => {
  async function seeded() {
    const rt = await buildTestDeps({ bootstrap: false, people: Object.fromEntries(PERSONAS.map((p) => [p.id, p.auth])) });
    await runSeed(rt.deps, SCENARIOS);
    const idOf = async (by: string, title: string) => (await rt.deps.submissionReader.listByUser(personaOid(by), { limit: 100 })).items.find((i) => i.title === title)!.id;
    return { rt, call: apiFor(rt.deps), idOf };
  }

  it('Security has a draft score waiting, AI’s was accepted and Compliance’s edited; Sam sees two scores labelled as a sample', async () => {
    const { call, idOf } = await seeded();
    const id = await idOf('sam-ortiz', REVIEW_AWAITING.title);
    const security = (await call('scores.get', 'reviewer-security', { params: { id, domain: 'security' } })).body;
    expect(security.draft).toMatchObject({ status: 'pending' });
    expect(security.confirmed).toBeUndefined();
    expect(security.confirm.allowed).toBe(true);
    const ai = (await call('scores.get', 'reviewer-ai', { params: { id, domain: 'ai' } })).body;
    expect(ai.confirmed).toMatchObject({ edited: false, sampleLabel: expect.stringMatching(/SAMPLE RUBRIC/) });
    const compliance = (await call('scores.get', 'reviewer-compliance', { params: { id, domain: 'compliance' } })).body;
    expect(compliance.confirmed).toMatchObject({ score: 4, edited: true });
    const mine = (await call('submissions.get', 'sam-ortiz', { params: { id } })).body.view;
    expect(mine.scores.map((s: { domain: string }) => s.domain).sort()).toEqual(['ai', 'compliance']);
    expect(mine.scores.every((s: { rubricLabel?: string }) => s.rubricLabel === 'Sample rubric')).toBe(true);
  });

  it('a draft summary waits in governance and is hidden from its owner; a confirmed summary on the decided request is read by its owner', async () => {
    const { call, idOf } = await seeded();
    const governance = await idOf('jamie-doe', REVIEW_GOVERNANCE.title);
    const draft = (await call('summary.get', 'bea-lin', { params: { id: governance } })).body;
    expect(draft.draft).toMatchObject({ status: 'pending' });
    expect((await call('submissions.get', 'jamie-doe', { params: { id: governance } })).body.view.committeeSummary).toBeUndefined();
    const decided = await idOf('sam-ortiz', REVIEW_DECIDED_CONDITIONS.title);
    const read = (await call('summary.get', 'bea-lin', { params: { id: decided } })).body;
    expect(read.confirmed).toMatchObject({ confirmedBy: 'Bea Lin', edited: false });
    expect((await call('submissions.get', 'sam-ortiz', { params: { id: decided } })).body.view.committeeSummary).toContain('The request:');
  });

  it('follow-up proposals wait for the analyst, and one approved question waits to be sent; the owner sees none of it', async () => {
    const { call, idOf } = await seeded();
    const unassigned = await idOf('jamie-doe', BA_TRIAGE_UNASSIGNED.title);
    const a = (await call('followUps.list', 'bea-lin', { params: { id: unassigned } })).body;
    expect(a.proposals).toHaveLength(3);
    expect(a.followUps).toEqual([]);
    // D-66: the request that carries the approved question is the one path P11 opens (Prior-authorization status board moved on to governance).
    const assigned = await idOf(PAGING_ASSIGNED.by, PAGING_ASSIGNED.title);
    const b = (await call('followUps.list', 'bea-lin', { params: { id: assigned } })).body;
    expect(b.proposals).toHaveLength(1);
    expect(b.followUps).toEqual([expect.objectContaining({ status: 'approved', approvedBy: 'Bea Lin' })]);
    expect((await call('submissions.get', 'sam-ortiz', { params: { id: assigned } })).body.view.infoRequest).toBeUndefined();
  });

  it('is safe to run twice: a second run adds nothing', async () => {
    const { rt, idOf } = await seeded();
    const id = await idOf('sam-ortiz', REVIEW_AWAITING.title);
    const before = (await rt.deps.aiSuggestions.list(id)).length;
    const scored = SCENARIOS.find((s) => s.name === 'scored')!;
    await scored.run({ deps: rt.deps, clock: new SteppedClock(), personas: PERSONAS });
    expect((await rt.deps.aiSuggestions.list(id)).length).toBe(before);
  });
});
