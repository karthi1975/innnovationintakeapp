// T21 (ARCH-evidence-desk ADR-E9): two optional fields on the review page, `actions.signOff.unmetRequirementIds` and
// `routedReasons`. Nothing new is stored, today's sentences do not change, and a reader who cannot read the review gets neither.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Definition, Question, View } from '@intake/shared/definitions/types';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import { signOffHash } from '@intake/shared/engine/workflow/index';
import { mkDef, reqSettings, secIrq, secQuestions } from '@intake/shared/engine/workflow/doorsFixture';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { loadReviewForRead } from '../../src/usecases/review/gate.ts';
import { buildReviewDetail } from '../../src/usecases/review/view.ts';
import { makeDoorRequest, PEOPLE_DOORS, TYPE_ID } from '../contracts/doors.world.ts';
import { apiFor, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { ok } from '../workspace/world.ts';

const dq = (id: string): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type: 'longText', groups: [1], required: true, scope: 'door' });
const view = (id: string, questionIds: string[]): View => ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;

function gated(extra: DoorRequirement[] = []): Definition {
  const legalQ: DoorRequirement = { id: 'legal.q', domain: 'legal', label: 'Legal questions', purpose: 'Because.', status: 'active', settings: reqSettings({ responsible: ['reviewer', 'ba'] }), contact: null, source: 'test', kind: 'questions', viewId: 'door.leg' };
  const base = mkDef([secQuestions({ responsible: ['reviewer', 'ba'] }), secIrq({ responsible: ['reviewer', 'ba'] }), legalQ, ...extra]);
  return { ...base, typeId: TYPE_ID, questions: [...base.questions, dq('door.leg')], views: [...base.views, view('door.leg', ['door.leg'])] };
}

describe('actions.signOff.unmetRequirementIds', () => {
  let rt: TestRuntime;
  let call: ReturnType<typeof apiFor>;
  let id: string;
  const get = (who: string, domain = 'security') => call('review.get', who, { params: { id, domain } });
  const answer = (who: string, requirementId: string, qid: string) =>
    call('doors.saveAnswers', who, { params: { id }, body: { requirementId, answers: { [qid]: 'Reviewed.' }, baseRevs: {}, commit: true } });

  async function start(def: Definition = gated()): Promise<void> {
    rt = await buildTestDeps({ people: PEOPLE_DOORS });
    await rt.deps.definitionStore.putCatalogEntry({ id: TYPE_ID, label: 'Door test', description: 'Test type.', referencePrefix: 'DT', order: 99, publishedVersion: null, version: 1 }, null);
    await rt.deps.definitionStore.publish(TYPE_ID, def, null, 'T21 tests.', 'system:test');
    id = (await makeDoorRequest(rt)).id;
    call = apiFor(rt.deps);
  }
  beforeEach(async () => start());

  it('names the blocking requirement to the reviewer, and the ids are ones already in `requirements`', async () => {
    const page = ok(await get('dana')).body;
    expect(page.actions.signOff.allowed).toBe(false);
    expect(page.actions.signOff.unmetRequirementIds).toEqual(['security.q']);
    const listed = page.requirements.map((r: { requirementId: string }) => r.requirementId);
    for (const rid of page.actions.signOff.unmetRequirementIds) expect(listed).toContain(rid);
    // The sentence is exactly what it was.
    expect(page.actions.signOff.reasons).toEqual(['Security sign-off needs: Security questions answered']);
  });

  it('is absent once the requirement is answered, and sign-off is allowed', async () => {
    ok(await answer('dana', 'security.q', 'door.sec'));
    const page = ok(await get('dana')).body;
    expect(page.actions.signOff).toEqual({ allowed: true, reasons: [] });
  });

  it('is absent when the refusal has another reason: a BA who cannot sign, a closed stage, already signed on these answers', async () => {
    const asBa = ok(await get('bea')).body;
    expect(asBa.actions.signOff.allowed).toBe(false);
    expect(asBa.actions.signOff.reasons[0]).toBe('Only a Security reviewer can do this.');
    expect(asBa.actions.signOff).not.toHaveProperty('unmetRequirementIds');
    // Read straight from the builder for the stage and the closed review, which need a request in another state.
    const scope = await loadReviewForRead(rt.deps, PEOPLE_DOORS['dana']!, id, 'security');
    const wrongStage = buildReviewDetail(scope.def, { ...scope.ws, stage: 'assessment' }, PEOPLE_DOORS['dana']!, 'security', scope.review, scope.doors);
    expect(wrongStage.actions.signOff.allowed).toBe(false);
    expect(wrongStage.actions.signOff.reasons[0]).toContain('Sign-off is not open');
    expect(wrongStage.actions.signOff).not.toHaveProperty('unmetRequirementIds');
    const done = { ...scope.review, status: 'signedOff' as const, answersHash: signOffHash(scope.def, scope.ws, 'security', scope.doors?.input) };
    const ws = { ...scope.ws, domainReviews: scope.ws.domainReviews.map((r) => (r.domain === 'security' ? done : r)) };
    const signed = buildReviewDetail(scope.def, ws, PEOPLE_DOORS['dana']!, 'security', done, scope.doors);
    expect(signed.actions.signOff.reasons[0]).toContain('already signed off');
    expect(signed.actions.signOff.allowed).toBe(false);
    expect(signed.actions.signOff).not.toHaveProperty('unmetRequirementIds');
  });

  it('is absent when the requirement is waived, and lists only the unmet ones when two block', async () => {
    await start(gated([{ ...secIrq({ responsible: ['reviewer', 'ba'], blocks: { signOff: true, transitionIds: [] } }), id: 'security.second', label: 'Second check' }]));
    expect(ok(await get('dana')).body.actions.signOff.unmetRequirementIds).toEqual(['security.q', 'security.second']);
    const doors = ok(await call('doors.get', 'bea', { params: { id } })).body;
    const version = doors.requirements.find((r: { requirementId: string }) => r.requirementId === 'security.q').version;
    ok(await call('doors.waive', 'bea', { params: { id, rid: 'security.q' }, body: { reason: 'Not needed for this pilot.', expectedVersion: version } }));
    expect(ok(await get('dana')).body.actions.signOff.unmetRequirementIds).toEqual(['security.second']);
  });

  it('a reader who may not read the review gets nothing: the submitter, another domain, and no one at all', async () => {
    for (const who of ['sam', 'rae', 'lena']) {
      const r: ApiResult = await get(who);
      expect(r.status, who).toBe(403);
      expect(JSON.stringify(r.body)).not.toContain('unmetRequirementIds');
      expect(JSON.stringify(r.body)).not.toContain('security.q');
    }
  });

  it('a request type with no door requirements sends no list and no `requirements`', async () => {
    await start(mkDef([]) as Definition);
    const page = ok(await get('dana')).body;
    expect(page.actions.signOff).not.toHaveProperty('unmetRequirementIds');
    expect(page).not.toHaveProperty('requirements');
  });

  it('stores nothing: the request item is as it was after a read', async () => {
    const before = JSON.stringify(await rt.deps.submissionReader.load(id));
    ok(await get('dana'));
    ok(await get('bea'));
    expect(JSON.stringify(await rt.deps.submissionReader.load(id))).toBe(before);
  });
});

describe('routedReasons', () => {
  const people = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
  let rt: TestRuntime;
  let call: ReturnType<typeof apiFor>;
  beforeEach(async () => {
    rt = await buildTestDeps({ bootstrap: false, people });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
    call = apiFor(rt.deps);
  });
  const idOf = async (key: 'E1' | 'E2' | 'E3' | 'E4' | 'E6'): Promise<string> => {
    const all = [...(await rt.deps.submissionReader.listByUser(people['sam-ortiz']!.oid, { limit: 100 })).items, ...(await rt.deps.submissionReader.listByUser(people['jamie-doe']!.oid, { limit: 100 })).items];
    return all.find((i) => i.title === frontDoorExample(key).title)!.id;
  };
  const reasons = async (key: 'E1' | 'E2' | 'E3' | 'E4' | 'E6', domain: string, who = 'bea-lin') => ok(await call('review.get', who, { params: { id: await idOf(key), domain } })).body;

  it('sends one line per held reason that, joined with a space, equal routedReason exactly', async () => {
    let seen = 0;
    for (const key of ['E1', 'E2', 'E3', 'E4', 'E6'] as const) {
      const ws = (await rt.deps.submissionReader.load(await idOf(key)))!;
      for (const r of ws.domainReviews) {
        const page = await reasons(key, r.domain);
        if (page.routedReasons === undefined) continue;
        seen += 1;
        expect(page.routedReasons.length).toBeGreaterThanOrEqual(2);
        expect(page.routedReasons.join(' ')).toBe(page.routedReason);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('is absent when the sentence is a decision by hand, and the sentence is unchanged', async () => {
    const id = await idOf('E3');
    const ws = (await rt.deps.submissionReader.load(id))!;
    ok(await call('workspace.routingAdd', 'bea-lin', { params: { id }, body: { domains: ['data'], reason: 'The request also stores student records.', expectedVersion: ws.version } }));
    const page = ok(await call('review.get', 'bea-lin', { params: { id, domain: 'data' } })).body;
    expect(page.routedReason).toContain('Changed by hand');
    expect(page).not.toHaveProperty('routedReasons');
  });

  it('is absent when a question label changed since the sentence was stored', async () => {
    const def = (await rt.deps.definitions.getPublished('itRequest'))!;
    let found: { id: string; domain: string } | undefined;
    for (const k of ['E1', 'E2', 'E3', 'E4', 'E6'] as const) {
      for (const r of (await rt.deps.submissionReader.load(await idOf(k)))!.domainReviews) if (found === undefined && (await reasons(k, r.domain)).routedReasons) found = { id: await idOf(k), domain: r.domain };
    }
    expect(found).toBeDefined();
    const bea = people['bea-lin']!;
    const scope = await loadReviewForRead(rt.deps, bea, found!.id, found!.domain);
    const leaf = scope.ws.routing!.results.find((r) => r.domain === found!.domain)!.trace.find((l) => l.result === true && (l.ref as { answer?: string } | undefined)?.answer !== undefined)!;
    const qid = (leaf.ref as { answer: string }).answer;
    const renamed: Definition = { ...def, questions: def.questions.map((q) => (q.id === qid ? { ...q, label: `${q.label} (renamed)` } : q)) };
    const before = buildReviewDetail(def, scope.ws, bea, found!.domain, scope.review, scope.doors);
    const after = buildReviewDetail(renamed, scope.ws, bea, found!.domain, scope.review, scope.doors);
    expect(before.routedReasons).toBeDefined();
    expect(after.routedReason).toBe(before.routedReason);
    expect(after).not.toHaveProperty('routedReasons');
  });

  it('another request type sends no lines (its sentences are the rule text)', async () => {
    // The Innovation seed asks the requester to confirm routing, so its reasons keep their old wording.
    const w = await buildTestDeps({ people: PEOPLE_DOORS });
    await w.deps.definitionStore.putCatalogEntry({ id: TYPE_ID, label: 'Door test', description: 'Test type.', referencePrefix: 'DT', order: 99, publishedVersion: null, version: 1 }, null);
    await w.deps.definitionStore.publish(TYPE_ID, gated(), null, 'T21 tests.', 'system:test');
    const rid = (await makeDoorRequest(w)).id;
    const page = ok(await apiFor(w.deps)('review.get', 'dana', { params: { id: rid, domain: 'security' } })).body;
    expect(page).not.toHaveProperty('routedReasons');
  });

  it('a reader who may not read the review gets neither field', async () => {
    const id = await idOf('E3');
    for (const who of ['jamie-doe', 'sam-ortiz']) {
      const r = await call('review.get', who, { params: { id, domain: 'security' } });
      expect(r.status, who).toBe(403);
      expect(JSON.stringify(r.body)).not.toContain('routedReasons');
    }
  });
});
