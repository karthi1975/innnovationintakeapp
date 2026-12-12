// The owner's door responses after D-60: there is no private staff draft on anything the owner works on, so the owner's
// AI-draft decision and a write that loses a race are told the same revisions and versions as GET /doors, and the owner
// is never told the stored version of the whole item (it moves on staff typing elsewhere).
import { describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import { suggestionId as makeSuggestionId } from '../../src/ai/suggestionIds.ts';
import { ok } from '../workspace/world.ts';
import { ids, setup } from './doorsSubmitterWorld.ts';

const q = ids('q', 'statusAndContent', true);
const field = `door.${q}`;

async function world() {
  const w = await setup();
  const save = (who: string, value: string, base: number, commit?: boolean) =>
    w.call('doors.saveAnswers', who, { params: w.params(), body: { requirementId: q, answers: { [field]: value }, baseRevs: { [field]: base }, ...(commit ? { commit } : {}) } });
  const get = async (who: string) => ok(await w.call('doors.get', who, { params: w.params() })).body;
  const suggest = async (n: number) => {
    const jobId = `OWNERJOB000000000000000000${n}`;
    const sid = makeSuggestionId(jobId, 1);
    await w.rt.deps.aiJobs.createJob({ id: jobId, submissionId: w.agg.id, task: 'doorDraft', domain: 'security', status: 'succeeded', requestedBy: 'oid-sam', createdAt: '2026-01-05T09:00:00.000Z' });
    await w.rt.deps.aiSuggestions.putMany([{ id: sid, submissionId: w.agg.id, jobId, task: 'doorDraft', payload: { questionId: field, value: 'A made-up draft.', quote: 'made up', requirementId: q }, verified: true }]);
    return sid;
  };
  return { ...w, save, get, suggest };
}

describe('the owner AI-draft decision is told what GET /doors tells', () => {
  it('rejecting a draft returns the same revisions and version as GET /doors, whatever staff typed on other requirements', async () => {
    const { call, params, save, get, suggest } = await world();
    const sid = await suggest(1);
    ok(await save('sam', 'Mine', 0));
    const staffOnly = ids('q', 'statusAndContent', false);
    ok(await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: staffOnly, answers: { [`door.${staffOnly}`]: 'Staff typing' }, baseRevs: {} } }));
    const done = ok(await call('doors.aiDecide', 'sam', { params: { ...params(q), sid }, body: { decision: 'reject' } }));
    const mine = await get('sam');
    expect({ revs: done.body.answerRevs, version: done.body.answersVersion }).toEqual({ revs: mine.answerRevs, version: mine.answersVersion });
  });

  it('accepting a draft over a value staff saved is refused until the owner confirms the replacement, then saves and returns the same numbers as GET /doors', async () => {
    const { call, params, save, get, suggest } = await world();
    const sid = await suggest(2);
    ok(await save('bea', 'Staff value', 0));
    const refused = await call('doors.aiDecide', 'sam', { params: { ...params(q), sid }, body: { decision: 'accept' } });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('WOULD_OVERWRITE');
    const done = ok(await call('doors.aiDecide', 'sam', { params: { ...params(q), sid }, body: { decision: 'accept', replaceExisting: true } }));
    const mine = await get('sam');
    expect(mine.answers[field]).toBe('A made-up draft.');
    expect({ revs: done.body.answerRevs, version: done.body.answersVersion }).toEqual({ revs: mine.answerRevs, version: mine.answersVersion });
  });

  it('accepting a draft is refused in words when the owner may not read the requirement', async () => {
    const w = await setup();
    const id = ids('q', 'nothing', true);
    const jobId = 'OWNERJOB0000000000000000009';
    const sid = makeSuggestionId(jobId, 1);
    await w.rt.deps.aiJobs.createJob({ id: jobId, submissionId: w.agg.id, task: 'doorDraft', domain: 'security', status: 'succeeded', requestedBy: 'oid-sam', createdAt: '2026-01-05T09:00:00.000Z' });
    await w.rt.deps.aiSuggestions.putMany([{ id: sid, submissionId: w.agg.id, jobId, task: 'doorDraft', payload: { questionId: `door.${id}`, value: 'A made-up draft.', quote: 'made up', requirementId: id }, verified: true }]);
    const r = await w.call('doors.aiDecide', 'sam', { params: { ...w.params(id), sid }, body: { decision: 'accept' } });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/not allowed to see/i);
  });
});

describe('a write that keeps losing races', () => {
  it('tells the owner nothing about the stored version, and tells staff as before', async () => {
    for (const [who, expected] of [['sam', false], ['bea', true]] as const) {
      const { rt, save } = await world();
      ok(await save('sam', 'Mine', 0));
      rt.deps.doors.putAnswers = async () => {
        throw new ConflictError('doorAnswers', 777);
      };
      const lost = await save(who, 'Again', 1);
      expect(lost.status, who).toBe(409);
      expect(lost.body.error.currentVersion !== undefined, who).toBe(expected);
    }
  });
});
