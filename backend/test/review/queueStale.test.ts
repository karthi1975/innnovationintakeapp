// A sign-off that is out of date because the domain's own door answers changed after it, while the request is still in domain review, is
// "needs another look": it comes back in the `needsReReview` read of the domain queue, with its count, and not in the signed-off one.
// (The usual path, back to assessment and send again, already stores needsReReview. A change to door answers or files is not a write of the
// request, so nothing stored moves: the queue judges it on read, only for signed-off reviews of requests still open.)
import { describe, expect, it, vi } from 'vitest';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { Definition, Question, View } from '@intake/shared/definitions/types';
import { mkDef, reqSettings, secIrq, secQuestions } from '@intake/shared/engine/workflow/doorsFixture';
import { makeDoorRequest, PEOPLE_DOORS, TYPE_ID } from '../contracts/doors.world.ts';
import { apiFor } from '../helpers/api.ts';
import { domainReviewItem } from '../../src/adapters/table/mappers/submissions.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { ok } from '../workspace/world.ts';

const dq = (id: string): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type: 'longText', groups: [1], required: true, scope: 'door' });
const view = (id: string, questionIds: string[]): View => ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;
function gated(): Definition {
  const legalQ: DoorRequirement = { id: 'legal.q', domain: 'legal', label: 'Legal questions', purpose: 'Because.', status: 'active', settings: reqSettings({ responsible: ['reviewer', 'ba'] }), contact: null, source: 'test', kind: 'questions', viewId: 'door.leg' };
  const base = mkDef([secQuestions({ responsible: ['reviewer', 'ba'] }), secIrq({ responsible: ['reviewer', 'ba'] }), legalQ]);
  return { ...base, typeId: TYPE_ID, questions: [...base.questions, dq('door.leg')], views: [...base.views, view('door.leg', ['door.leg'])] };
}

async function makeDoorWorld() {
  const rt = await buildTestDeps({ people: PEOPLE_DOORS });
  await rt.deps.definitionStore.putCatalogEntry({ id: TYPE_ID, label: 'Door test', description: 'Test type.', referencePrefix: 'DT', order: 99, publishedVersion: null, version: 1 }, null);
  await rt.deps.definitionStore.publish(TYPE_ID, gated(), null, 'Stale tests.', 'system:test');
  const id = (await makeDoorRequest(rt)).id;
  return { rt, call: apiFor(rt.deps), id };
}
type W = Awaited<ReturnType<typeof makeDoorWorld>>;
const answer = (w: W, who: string, requirementId: string, qid: string, text: string, baseRevs: Record<string, number> = {}) =>
  w.call('doors.saveAnswers', who, { params: { id: w.id }, body: { requirementId, answers: { [qid]: text }, baseRevs, commit: true } });
const reviewVersion = async (w: W, domain: string): Promise<number> => ((await w.rt.deps.submissionReader.load(w.id))!.domainReviews.find((r) => r.domain === domain)!.version ?? 0);
const sign = async (w: W, domain: string, who: string) => w.call('review.signOff', who, { params: { id: w.id, domain }, body: { expectedVersion: await reviewVersion(w, domain) } });
const queue = async (w: W, who: string, domain: string, status?: string) =>
  ok(await w.call('review.queue', who, { params: { typeId: 'doortest', domain }, query: status ? { status } : {} })).body;

async function signedSecurity(): Promise<W> {
  const w = await makeDoorWorld();
  ok(await answer(w, 'dana', 'security.q', 'door.sec', 'Reviewed and fine.'));
  ok(await sign(w, 'security', 'dana'));
  return w;
}
const changeSecurityAnswer = async (w: W) => {
  const rev = ok(await w.call('doors.get', 'bea', { params: { id: w.id } })).body.answerRevs['door.sec'] as number;
  ok(await answer(w, 'dana', 'security.q', 'door.sec', 'A different answer, written after the sign-off.', { 'door.sec': rev }));
};

describe('a sign-off made out of date by a door change', () => {
  it('stays under Finished while it is current', async () => {
    const w = await signedSecurity();
    const q = await queue(w, 'dana', 'security', 'signedOff');
    expect(q.items.map((i: { reviewStatus: string }) => i.reviewStatus)).toEqual(['signedOff']);
    expect(q.counts).toEqual({ awaiting: 0, needsReReview: 0, signedOff: 1 });
  });

  it('moves to the needs-another-look read, with its count, and leaves the signed-off one', async () => {
    const w = await signedSecurity();
    await changeSecurityAnswer(w);
    const again = await queue(w, 'dana', 'security', 'needsReReview');
    expect(again.items).toHaveLength(1);
    expect(again.items[0]).toMatchObject({ id: w.id, domain: 'security', reviewStatus: 'stale' });
    expect(again.total).toBe(1);
    expect(again.counts).toEqual({ awaiting: 0, needsReReview: 1, signedOff: 0 });
    const done = await queue(w, 'dana', 'security', 'signedOff');
    expect(done.items).toEqual([]);
    expect(done.total).toBe(0);
    expect(done.counts).toEqual({ awaiting: 0, needsReReview: 1, signedOff: 0 });
    // The awaiting read is as it was: one query, the stored counts (the page reads the counts from the needs-another-look read).
    expect((await queue(w, 'dana', 'security')).counts).toEqual({ awaiting: 0, needsReReview: 0, signedOff: 1 });
  });

  it('is judged per domain: another domain\'s sign-off stays where it was', async () => {
    const w = await signedSecurity();
    ok(await answer(w, 'lena', 'legal.q', 'door.leg', 'Fine.'));
    await changeSecurityAnswer(w);
    expect((await queue(w, 'lena', 'legal')).counts.needsReReview).toBe(0);
  });

  it('comes back to Finished once it is signed again', async () => {
    const w = await signedSecurity();
    await changeSecurityAnswer(w);
    ok(await sign(w, 'security', 'dana'));
    const q = await queue(w, 'dana', 'security');
    expect(q.counts).toEqual({ awaiting: 0, needsReReview: 0, signedOff: 1 });
    expect((await queue(w, 'dana', 'security', 'signedOff')).items).toHaveLength(1);
  });

  it('shows the same rows to a coordinator and an administrator, and nothing new to anybody else', async () => {
    const w = await signedSecurity();
    await changeSecurityAnswer(w);
    for (const who of ['bea', 'ada']) expect((await queue(w, who, 'security', 'needsReReview')).items, who).toHaveLength(1);
    const status = async (who: string) => (await w.call('review.queue', who, { params: { typeId: 'doortest', domain: 'security' }, query: { status: 'needsReReview' } })).status;
    expect(await status('lena')).toBe(403);
    expect(await status('sam')).toBe(403);
    expect(await status(undefined as unknown as string)).toBe(401);
    void PEOPLE_DOORS;
  });

  it('costs nothing more when nothing is signed off: no request is listed by stage and none is loaded for it', async () => {
    const w = await makeDoorWorld();
    const byStage = vi.spyOn(w.rt.deps.submissionReader, 'listByStage');
    await queue(w, 'dana', 'security');
    expect(byStage).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('judges only requests still in domain review or governance: a decided one stays under Finished', async () => {
    const w = await signedSecurity();
    await changeSecurityAnswer(w);
    const agg = (await w.rt.deps.submissionReader.load(w.id))!;
    await w.rt.deps.submissionWriter.commit({ ...agg, stage: 'decided', previousStage: 'governance', stageEnteredAt: agg.updatedAt }, agg.version, []);
    const q = await queue(w, 'dana', 'security');
    expect(q.counts).toEqual({ awaiting: 0, needsReReview: 0, signedOff: 1 });
  });

  it('D8: a sign-off with no stored hash is out of date here too, as on the review page and in governance', async () => {
    const w = await signedSecurity();
    const agg = (await w.rt.deps.submissionReader.load(w.id))!;
    const review = agg.domainReviews.find((r) => r.domain === 'security')!;
    const { answersHash, ...noHash } = review;
    void answersHash;
    await w.rt.table.transact([{ kind: 'put', item: domainReviewItem(noHash as typeof review, agg) }]);
    const again = await queue(w, 'dana', 'security', 'needsReReview');
    expect(again.items.map((i: { id: string; reviewStatus: string }) => [i.id, i.reviewStatus])).toEqual([[w.id, 'stale']]);
    expect(again.counts).toEqual({ awaiting: 0, needsReReview: 1, signedOff: 0 });
    expect((await queue(w, 'dana', 'security', 'signedOff')).items).toEqual([]);
    // the coordinator's view of the same request agrees: the domain is "needs another look", not signed off
    const detail = ok(await w.call('review.get', 'dana', { params: { id: w.id, domain: 'security' } })).body;
    expect(detail.status).toBe('stale');
  });
});
