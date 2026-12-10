import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { getSubmission } from '../../../usecases/submissions/index.ts';
import { personaOid, PERSONAS } from '../../personas.ts';
import { runSeed } from '../index.ts';
import { SteppedClock } from '../steppedClock.ts';
import { JAMIE_AI_DRAFT, JAMIE_DRAFT, SAM_DRAFT, SAM_INFO_REQUEST, SAM_MORE_INFO, SAM_TRIAGE, submitterScenario } from './submitter.ts';

const sam = { ...PERSONAS.find((p) => p.id === 'sam-ortiz')!.auth };
const jamie = { ...PERSONAS.find((p) => p.id === 'jamie-doe')!.auth };

describe('submitter seed scenario', () => {
  it('creates sam’s three requests and jamie’s draft through the use-cases', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    await runSeed(deps, [submitterScenario]);
    const mine = await deps.submissionReader.listByUser(personaOid('sam-ortiz'));
    const byTitle = new Map(mine.items.map((i) => [i.title, i]));
    expect([...byTitle.keys()].sort()).toEqual([SAM_DRAFT.title, SAM_MORE_INFO.title, SAM_TRIAGE.title].sort());
    expect(byTitle.get(SAM_DRAFT.title)).toMatchObject({ stage: 'draft' });
    expect(byTitle.get(SAM_DRAFT.title)?.reference).toBeUndefined();
    expect(byTitle.get(SAM_TRIAGE.title)).toMatchObject({ stage: 'triage', reference: expect.stringMatching(/^INN-2026-\d{4}$/) });
    expect(byTitle.get(SAM_MORE_INFO.title)).toMatchObject({ stage: 'moreInfo', reference: expect.stringMatching(/^INN-2026-\d{4}$/) });
    const jamies = await deps.submissionReader.listByUser(personaOid('jamie-doe'));
    expect(jamies.items.map((i) => [i.title, i.stage]).sort()).toEqual([[JAMIE_AI_DRAFT.title, 'draft'], [JAMIE_DRAFT.title, 'draft']].sort());
  });

  it('jamie has a draft where AI is Yes and its follow-up is still empty, so it cannot be sent yet (D-54)', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    await runSeed(deps, [submitterScenario]);
    const mine = await deps.submissionReader.listByUser(jamie.oid);
    const draft = await getSubmission(deps, jamie, mine.items.find((i) => i.title === JAMIE_AI_DRAFT.title)!.id);
    if (draft.audience !== 'submitter') throw new Error('expected the submitter view');
    expect(draft.view.answers['basics.usesAI']).toMatchObject({ value: true });
    expect(draft.view.answers).not.toHaveProperty('basics.aiPurpose');
    expect(draft.actions.find((a) => a.transitionId === 'submit')).toMatchObject({ allowed: false, code: 'REQUIREMENT_UNMET' });
    expect(draft.actions.find((a) => a.transitionId === 'submit')?.reasons.join(' ')).toContain('What would the AI do in this idea?');
  });

  it('the draft stops at question 4 and the pending request is readable as the submitter sees it', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    await runSeed(deps, [submitterScenario]);
    const mine = await deps.submissionReader.listByUser(sam.oid);
    const draft = await getSubmission(deps, sam, mine.items.find((i) => i.title === SAM_DRAFT.title)!.id);
    if (draft.audience !== 'submitter') throw new Error('expected the submitter view');
    expect(Object.keys(draft.view.answers).sort()).toEqual(['basics.description', 'basics.title', 'strat.problem']);
    const info = await getSubmission(deps, sam, mine.items.find((i) => i.title === SAM_MORE_INFO.title)!.id);
    if (info.audience !== 'submitter') throw new Error('expected the submitter view');
    expect(info.view.infoRequest).toMatchObject({ message: SAM_INFO_REQUEST, askedQuestionIds: ['basics.beneficiaries'], askedBy: 'Bea Lin' });
    expect(info.actions.find((a) => a.transitionId === 'respondInfo')).toMatchObject({ allowed: false, code: 'REQUIREMENT_UNMET' });
    const triage = await deps.submissionReader.listByStage('innovation', 'triage');
    expect(triage.items.map((i) => i.title)).toEqual([SAM_TRIAGE.title]);
  });

  it('is idempotent: running the scenario again, or the whole seed again, adds nothing', async () => {
    const { deps } = await buildTestDeps({ bootstrap: false });
    await runSeed(deps, [submitterScenario]);
    const count = async (oid: string): Promise<number> => (await deps.submissionReader.listByUser(oid)).items.length;
    const before = [await count(sam.oid), await count(jamie.oid)];
    await submitterScenario.run({ deps, clock: new SteppedClock('2026-02-01T00:00:00.000Z'), personas: PERSONAS });
    await runSeed(deps, [submitterScenario]);
    expect([await count(sam.oid), await count(jamie.oid)]).toEqual(before);
    expect(before).toEqual([3, 2]);
    expect((await deps.submissionReader.findIdByReference('INN-2026-0003'))).toBeNull();
  });
});
