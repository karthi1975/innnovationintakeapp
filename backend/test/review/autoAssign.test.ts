// D-77 (6): a reviewer's first save of a domain answer, or the sign-off, takes an unassigned review, in the same write.
// Through the real routes: who may become assignee follows "Assign to me" exactly; nobody is ever taken over.
import { describe, expect, it } from 'vitest';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { Definition, Question, View } from '@intake/shared/definitions/types';
import { mkDef, reqSettings, secQuestions } from '@intake/shared/engine/workflow/doorsFixture';
import { makeDoorRequest, PEOPLE_DOORS, TYPE_ID } from '../contracts/doors.world.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { ok } from '../workspace/world.ts';

interface DoorWorld {
  rt: TestRuntime;
  call: ReturnType<typeof apiFor>;
  id: string;
}

// Security has one questions requirement that blocks its sign-off; Legal has its own. Reviewers and the coordinator may answer.
const dq = (id: string): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type: 'longText', groups: [1], required: true, scope: 'door' });
const doorView = (id: string, questionIds: string[]): View => ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;
function definition(): Definition {
  const legalQ: DoorRequirement = { id: 'legal.q', domain: 'legal', label: 'Legal questions', purpose: 'Because.', status: 'active', settings: reqSettings({ responsible: ['reviewer', 'ba'] }), contact: null, source: 'test', kind: 'questions', viewId: 'door.leg' };
  const base = mkDef([secQuestions({ responsible: ['reviewer', 'ba'] }), legalQ]);
  return { ...base, typeId: TYPE_ID, questions: [...base.questions, dq('door.leg')], views: [...base.views, doorView('door.leg', ['door.leg'])] };
}

async function makeDoorWorld(): Promise<DoorWorld> {
  const rt = await buildTestDeps({ people: PEOPLE_DOORS, table: new MemoryItemTable() });
  await rt.deps.definitionStore.putCatalogEntry({ id: TYPE_ID, label: 'Door test', description: 'Test type.', referencePrefix: 'DT', order: 99, publishedVersion: null, version: 1 }, null);
  await rt.deps.definitionStore.publish(TYPE_ID, definition(), null, 'Auto-assign tests.', 'system:test');
  const agg = await makeDoorRequest(rt);
  return { rt, call: apiFor(rt.deps), id: agg.id };
}

const security = async (w: DoorWorld) => (await w.rt.deps.submissionReader.load(w.id))!.domainReviews.find((r) => r.domain === 'security')!;
const events = async (w: DoorWorld, action: string) => (await w.rt.deps.submissionReader.history(w.id, { staff: true })).items.filter((e) => e.action === action);
const save = async (w: DoorWorld, who: string, text: string | null = 'Reviewed.') => {
  const rev = ((ok(await w.call('doors.get', 'bea', { params: { id: w.id } })).body.answerRevs ?? {})['door.sec'] ?? 0) as number;
  return w.call('doors.saveAnswers', who, { params: { id: w.id }, body: { requirementId: 'security.q', answers: text === null ? {} : { 'door.sec': text }, baseRevs: { 'door.sec': rev }, commit: true } });
};
const signOff = async (w: DoorWorld, who: string) => w.call('review.signOff', who, { params: { id: w.id, domain: 'security' }, body: { expectedVersion: (await security(w)).version ?? 0 } });
const assign = async (w: DoorWorld, who: string, oid: string) => w.call('review.assign', who, { params: { id: w.id, domain: 'security' }, body: { oid, expectedVersion: (await security(w)).version ?? 0 } });

describe('automatic assignment on the first save or sign-off (D-77 item 6)', () => {
  it('a reviewer\'s first save of their domain answers takes the unassigned review, and history says it was automatic', async () => {
    const w = await makeDoorWorld();
    expect((await security(w)).assignee).toBeUndefined();
    ok(await save(w, 'dana'));
    expect((await security(w)).assignee).toMatchObject({ oid: 'oid-dana', name: 'Dana Cho' });
    const [e] = await events(w, 'reviewAssigned');
    expect(e).toMatchObject({ domain: 'security', visibility: 'staff', actor: { oid: 'oid-dana' }, detail: { from: null, to: { oid: 'oid-dana', name: 'Dana Cho' }, automatic: true } });
    const page = ok(await w.call('review.get', 'dana', { params: { id: w.id, domain: 'security' } })).body;
    expect(page).toMatchObject({ assignedToMe: true, assignee: { name: 'Dana Cho' } });
  });

  it('does not take it again, and never takes it from someone who holds it (a second reviewer saves, the first keeps it)', async () => {
    const w = await makeDoorWorld();
    ok(await save(w, 'dana'));
    ok(await save(w, 'dev', 'A different note.'));
    expect((await security(w)).assignee?.oid).toBe('oid-dana');
    expect(await events(w, 'reviewAssigned')).toHaveLength(1);
  });

  it('keeps a hand-assigned reviewer when another reviewer saves', async () => {
    const w = await makeDoorWorld();
    ok(await assign(w, 'dev', 'oid-dev'));
    ok(await save(w, 'dana'));
    expect((await security(w)).assignee?.oid).toBe('oid-dev');
    expect(await events(w, 'reviewAssigned')).toHaveLength(1);
  });

  it('a save that changes nothing assigns nobody', async () => {
    const w = await makeDoorWorld();
    ok(await save(w, 'dana', null));
    expect((await security(w)).assignee).toBeUndefined();
  });

  it('the coordinator and the admin saving the same answers do not become the assignee (they may not use "Assign to me")', async () => {
    const w = await makeDoorWorld();
    expect((await assign(w, 'bea', 'oid-bea')).status).toBe(403);
    expect((await assign(w, 'ada', 'oid-ada')).status).toBe(403);
    ok(await save(w, 'bea', 'Coordinator note.'));
    ok(await save(w, 'ada', 'Admin note.'));
    expect((await security(w)).assignee).toBeUndefined();
    expect(await events(w, 'reviewAssigned')).toHaveLength(0);
  });

  it('a reviewer of another domain cannot save here, so cannot become the assignee', async () => {
    const w = await makeDoorWorld();
    expect([401, 403]).toContain((await save(w, 'lena')).status);
    expect((await save(w, 'rae')).status).toBe(403);
    expect((await security(w)).assignee).toBeUndefined();
  });

  it('the sign-off takes an unassigned review in the same write: one version step, a sign-off event and an automatic assignment', async () => {
    const w = await makeDoorWorld();
    ok(await w.call('doors.saveAnswers', 'bea', { params: { id: w.id }, body: { requirementId: 'security.q', answers: { 'door.sec': 'Done.' }, baseRevs: {}, commit: true } }));
    expect((await security(w)).assignee).toBeUndefined();
    const before = (await security(w)).version ?? 0;
    const r = ok(await signOff(w, 'dana')).body.review;
    expect(r).toMatchObject({ status: 'signedOff', assignedToMe: true, assignee: { name: 'Dana Cho' }, version: before + 1 });
    expect(await events(w, 'signOff')).toHaveLength(1);
    expect((await events(w, 'reviewAssigned'))[0]).toMatchObject({ detail: { automatic: true, to: { oid: 'oid-dana' } } });
  });

  it('a sign-off never takes a review someone holds', async () => {
    const w = await makeDoorWorld();
    ok(await save(w, 'dev', 'By Dev.'));
    ok(await signOff(w, 'dana'));
    expect((await security(w)).assignee?.oid).toBe('oid-dev');
    expect(await events(w, 'reviewAssigned')).toHaveLength(1);
  });

  it('sign-off stays with the domain\'s reviewers: the coordinator, the admin, other domains and the requester are refused', async () => {
    const w = await makeDoorWorld();
    ok(await save(w, 'dana'));
    for (const who of ['bea', 'ada', 'sam', 'rae']) expect((await signOff(w, who)).status, who).toBe(403);
    expect((await events(w, 'signOff'))).toHaveLength(0);
  });

  it('the sign-off request carries no confirmation flag: a body of only the version signs off', async () => {
    const w = await makeDoorWorld();
    ok(await save(w, 'dana'));
    const r = await w.call('review.signOff', 'dana', { params: { id: w.id, domain: 'security' }, body: { expectedVersion: (await security(w)).version ?? 0 } });
    expect(r.status).toBe(200);
  });
});
