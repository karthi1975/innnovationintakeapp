// Door requirements gate the existing sign-off and transition use-cases (D08), proved over HTTP on a small request type:
// Security has questions that block its sign-off and an outside form that blocks `toGovernance`; Legal has questions of
// its own. One suite, run on the in-memory table and on DynamoDB Local.
import { afterEach, describe, expect, it } from 'vitest';
import type { Definition, Question, View } from '@intake/shared/definitions/types';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import { legalDoc, mkDef, reqSettings, secIrq, secQuestions } from '@intake/shared/engine/workflow/doorsFixture';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { loadReviewForRead } from '../../src/usecases/review/gate.ts';
import { buildReviewDetail } from '../../src/usecases/review/view.ts';
import { makeDoorRequest, PEOPLE_DOORS, TYPE_ID } from '../contracts/doors.world.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { ok } from '../workspace/world.ts';

interface Env {
  table: () => Promise<{ table?: ItemTable; dispose: () => Promise<void> }>;
}

const dq = (id: string): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type: 'longText', groups: [1], required: true, scope: 'door' });
const view = (id: string, questionIds: string[]): View => ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;

function gatedDefinition(): Definition {
  const legalQ: DoorRequirement = {
    id: 'legal.q',
    domain: 'legal',
    label: 'Legal questions',
    purpose: 'Because.',
    status: 'active',
    settings: reqSettings({ responsible: ['reviewer', 'ba'] }),
    contact: null,
    source: 'test',
    kind: 'questions',
    viewId: 'door.leg',
  };
  const reqs: DoorRequirement[] = [secQuestions({ responsible: ['reviewer', 'ba'] }), secIrq({ responsible: ['reviewer', 'ba'] }), legalQ];
  void legalDoc;
  const base = mkDef(reqs);
  return { ...base, typeId: TYPE_ID, questions: [...base.questions, dq('door.leg')], views: [...base.views, view('door.leg', ['door.leg'])] };
}

export function runDoorGatingSuite(name: string, env: Env): void {
  describe(`Door gating of sign-off and transitions: ${name}`, () => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    async function world(): Promise<{ rt: TestRuntime; call: ReturnType<typeof apiFor>; id: string }> {
      const made = await env.table();
      dispose = made.dispose;
      const rt = await buildTestDeps({ people: PEOPLE_DOORS, table: made.table ?? new MemoryItemTable() });
      await rt.deps.definitionStore.putCatalogEntry({ id: TYPE_ID, label: 'Door test', description: 'Test type.', referencePrefix: 'DT', order: 99, publishedVersion: null, version: 1 }, null);
      await rt.deps.definitionStore.publish(TYPE_ID, gatedDefinition(), null, 'Door gating tests.', 'system:test');
      const agg = await makeDoorRequest(rt);
      return { rt, call: apiFor(rt.deps), id: agg.id };
    }
    type W = Awaited<ReturnType<typeof world>>;

    const reviewVersion = async (w: W, domain: string): Promise<number> => ((await w.rt.deps.submissionReader.load(w.id))!.domainReviews.find((r) => r.domain === domain)!.version ?? 0);
    const sign = async (w: W, domain: string, who: string) => w.call('review.signOff', who, { params: { id: w.id, domain }, body: { expectedVersion: await reviewVersion(w, domain) } });
    const reqVersion = async (w: W, rid: string): Promise<number> => ok(await w.call('doors.get', 'bea', { params: { id: w.id } })).body.requirements.find((r: { requirementId: string }) => r.requirementId === rid).version;
    const waive = async (w: W, rid: string) => w.call('doors.waive', 'bea', { params: { id: w.id, rid }, body: { reason: 'Not needed for this pilot.', expectedVersion: await reqVersion(w, rid) } });
    const answer = (w: W, who: string, requirementId: string, qid: string, text: string) =>
      w.call('doors.saveAnswers', who, { params: { id: w.id }, body: { requirementId, answers: { [qid]: text }, baseRevs: {}, commit: true } });
    const toGov = async (w: W) => w.call('submissions.transition', 'bea', { params: { id: w.id }, body: { transitionId: 'toGovernance', expectedVersion: (await w.rt.deps.submissionReader.load(w.id))!.version, governanceBodyId: 'DEC' } });

    it('refuses a sign-off while a blocking requirement is incomplete, naming it, and accepts it once the requirement is done', async () => {
      const w = await world();
      const r = await sign(w, 'security', 'dana');
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('REQUIREMENT_UNMET');
      expect(JSON.stringify(r.body)).toContain('Security sign-off needs: Security questions');
      ok(await answer(w, 'dana', 'security.q', 'door.sec', 'Reviewed and fine.'));
      ok(await sign(w, 'security', 'dana'));
    });

    it('lets a waiver unblock a sign-off', async () => {
      const w = await world();
      expect((await sign(w, 'security', 'dana')).status).toBe(409);
      ok(await waive(w, 'security.q'));
      ok(await sign(w, 'security', 'dana'));
    });

    it('blocks the move to governance while the outside form is open, with the reason in words, and a waiver unblocks it', async () => {
      const w = await world();
      ok(await waive(w, 'security.q'));
      ok(await answer(w, 'lena', 'legal.q', 'door.leg', 'Fine.'));
      ok(await sign(w, 'security', 'dana'));
      ok(await sign(w, 'legal', 'lena'));
      const blocked = await toGov(w);
      expect(blocked.status).toBe(409);
      expect(JSON.stringify(blocked.body)).toContain('needs: IRQ');
      const actions = ok(await w.call('submissions.get', 'bea', { params: { id: w.id } })).body.actions as { transitionId: string; allowed: boolean; reasons: string[] }[];
      const gov = actions.find((a) => a.transitionId === 'toGovernance')!;
      expect(gov.allowed).toBe(false);
      expect(gov.reasons.join(' ')).toContain('needs: IRQ');
      ok(await waive(w, 'security.irq'));
      const moved = ok(await toGov(w));
      expect(moved.body.toStage).toBe('governance');
    });

    it('explains on the review page why signing is not possible, and lists the door\'s requirements with their states', async () => {
      const w = await world();
      const scope = await loadReviewForRead(w.rt.deps, PEOPLE_DOORS['dana']!, w.id, 'security');
      const detail = buildReviewDetail(scope.def, scope.ws, PEOPLE_DOORS['dana']!, 'security', scope.review, scope.doors);
      expect(detail.actions.signOff.allowed).toBe(false);
      expect(detail.actions.signOff.reasons.join(' ')).toContain('Security sign-off needs: Security questions');
      expect(detail.requirements?.map((r) => r.requirementId).sort()).toEqual(['security.irq', 'security.q']);
      expect(detail.requirements?.find((r) => r.requirementId === 'security.q')).toMatchObject({ domain: 'security', state: 'notStarted' });
    });

    it('makes only the door whose door answers changed go stale', async () => {
      const w = await world();
      ok(await answer(w, 'dana', 'security.q', 'door.sec', 'Reviewed and fine.'));
      ok(await answer(w, 'lena', 'legal.q', 'door.leg', 'Fine.'));
      ok(await sign(w, 'security', 'dana'));
      ok(await sign(w, 'legal', 'lena'));
      const statuses = async () => {
        const scope = await loadReviewForRead(w.rt.deps, PEOPLE_DOORS['bea']!, w.id, 'security');
        return Object.fromEntries(buildReviewDetail(scope.def, scope.ws, PEOPLE_DOORS['bea']!, 'security', scope.review, scope.doors).peers.map((p) => [p.domain, p.status]));
      };
      expect(await statuses()).toEqual({ security: 'signedOff', legal: 'signedOff' });
      const rev = ok(await w.call('doors.get', 'bea', { params: { id: w.id } })).body.answerRevs['door.leg'] as number;
      ok(await w.call('doors.saveAnswers', 'lena', { params: { id: w.id }, body: { requirementId: 'legal.q', answers: { 'door.leg': 'A new answer.' }, baseRevs: { 'door.leg': rev }, commit: true } }));
      expect(await statuses()).toEqual({ security: 'signedOff', legal: 'stale' });
    });

    it('serves the door reasons, requirements and door-aware status through GET, assign and the queue', async () => {
      const w = await world();
      const page = ok(await w.call('review.get', 'dana', { params: { id: w.id, domain: 'security' } })).body;
      expect(page.actions.signOff.allowed).toBe(false);
      expect(page.actions.signOff.reasons.join(' ')).toContain('Security sign-off needs: Security questions');
      expect(page.requirements.map((r: { requirementId: string }) => r.requirementId).sort()).toEqual(['security.irq', 'security.q']);

      ok(await answer(w, 'dana', 'security.q', 'door.sec', 'Reviewed and fine.'));
      ok(await answer(w, 'lena', 'legal.q', 'door.leg', 'Fine.'));
      ok(await sign(w, 'security', 'dana'));
      ok(await sign(w, 'legal', 'lena'));
      const queueStatus = async (domain: string, who: string, status: string) =>
        ok(await w.call('review.queue', who, { params: { typeId: TYPE_ID, domain }, query: { status } })).body.items.map((i: { reviewStatus: string }) => i.reviewStatus);
      expect(await queueStatus('security', 'dana', 'signedOff')).toEqual(['signedOff']);
      expect(await queueStatus('legal', 'lena', 'signedOff')).toEqual(['signedOff']);
      const assigned = ok(await w.call('review.assign', 'dana', { params: { id: w.id, domain: 'security' }, body: { oid: 'oid-dana', expectedVersion: await reviewVersion(w, 'security') } })).body.review;
      expect(assigned.status).toBe('signedOff');
      expect(assigned.peers.map((p: { status: string }) => p.status)).toEqual(['signedOff', 'signedOff']);

      const rev = ok(await w.call('doors.get', 'bea', { params: { id: w.id } })).body.answerRevs['door.leg'] as number;
      ok(await w.call('doors.saveAnswers', 'lena', { params: { id: w.id }, body: { requirementId: 'legal.q', answers: { 'door.leg': 'Changed.' }, baseRevs: { 'door.leg': rev }, commit: true } }));
      expect(ok(await w.call('review.get', 'lena', { params: { id: w.id, domain: 'legal' } })).body.status).toBe('stale');
      expect(ok(await w.call('review.get', 'dana', { params: { id: w.id, domain: 'security' } })).body.status).toBe('signedOff');
    });
  });
}
