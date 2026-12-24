// "Accept all" (D-53): POST /api/submissions/{id}/ai-suggestions/decisions. One suite, run on the in-memory table and
// on DynamoDB Local, so the single-transaction and concurrency guarantees are proved on the real engine too.
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiSuggestion } from '@intake/shared/ports/index';
import { suggestionId } from '../../src/ai/suggestionIds.ts';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { buildTestDeps, TEST_SPONSOR_ANSWER, type TestRuntime } from '../helpers/deps.ts';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { FakeLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { NARRATIVE_WITH_AI, Q, goodResponse, modelAnswer } from './aiHelpers.ts';

interface Env {
  table: () => Promise<{ table?: ItemTable; dispose: () => Promise<void> }>;
}

const JOB = 'BATCHJOB000000000000000A';
type Call = ReturnType<typeof apiFor>;
interface Listed {
  id: string;
  questionId: string;
  status: string;
}

export function runBatchSuite(name: string, env: Env): void {
  describe(`Accept all, decisions in one request: ${name}`, () => {
    let rt: TestRuntime;
    let call: Call;
    let id: string;
    let dispose: () => Promise<void>;

    /** A draft owned by Sam with the suggestions of one prefill run (the job the fake model answers). */
    async function start(respond: () => unknown = goodResponse, saved: Record<string, unknown> = {}): Promise<{ list: () => Promise<Listed[]> }> {
      const made = await env.table();
      dispose = made.dispose;
      rt = await buildTestDeps({ people: PEOPLE, llm: new FakeLlmClient(respond), ...(made.table ? { table: made.table } : {}) });
      call = apiFor(rt.deps);
      id = (await call('submissions.create', 'sam', { body: { typeId: 'innovation' } })).body.view.id as string;
      if (Object.keys(saved).length > 0) expect((await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: saved, expectedVersion: 1 } })).status).toBe(200);
      const job = await call('ai.requestJob', 'sam', { params: { id }, body: { task: 'prefill', narrative: NARRATIVE_WITH_AI } });
      expect(job.status).toBe(202);
      await rt.queue.idle();
      return { list: async () => (await call('ai.listSuggestions', 'sam', { params: { id } })).body.items as Listed[] };
    }
    const version = async (): Promise<number> => (await rt.deps.submissionReader.load(id))!.version;
    const decideAll = (decisions: { suggestionId: string; decision: 'accept' | 'reject' }[], expectedVersion: number, who = 'sam') =>
      call('ai.decideSuggestionsBatch', who, { params: { id }, body: { expectedVersion, decisions } });
    const sidOf = (list: Listed[], questionId: string): string => list.find((s) => s.questionId === questionId)!.id;
    const answers = async () => (await rt.deps.submissionReader.load(id))!.answers;
    const events = async () => (await rt.deps.submissionReader.history(id, { staff: true })).items;

    /** Puts suggestions straight into the store, for cases the worker would not produce. */
    async function plant(items: { n: number; questionId: string; value: unknown; task?: AiSuggestion['task'] }[]): Promise<string[]> {
      const made: AiSuggestion[] = items.map((i) => ({
        id: suggestionId(JOB, i.n),
        submissionId: id,
        jobId: JOB,
        task: i.task ?? 'prefill',
        payload: { questionId: i.questionId, value: i.value, quote: 'a quote' },
        verified: true,
      }));
      await rt.deps.aiJobs.createJob({ id: JOB, submissionId: id, task: 'prefill', status: 'succeeded', requestedBy: 'x', createdAt: '2026-01-05T09:00:00.000Z' });
      await rt.deps.aiSuggestions.putMany(made);
      return made.map((m) => m.id);
    }

    beforeEach(() => {
      dispose = async () => undefined;
      return async () => dispose();
    });

    it('accepts every suggestion in one transaction: one version bump, one history event, one mark per answer', async () => {
      const { list } = await start();
      const sugs = await list();
      expect(sugs).toHaveLength(4);
      const v = await version();
      const before = (await events()).length;
      const r = await decideAll(sugs.map((s) => ({ suggestionId: s.id, decision: 'accept' as const })), v);
      expect(r.status).toBe(200);
      expect(r.body.version).toBe(v + 1);
      expect(r.body.skipped).toEqual([]);
      expect(r.body.applied.map((a: { id: string; status: string }) => [a.id, a.status])).toEqual(sugs.map((s) => [s.id, 'accepted']));
      expect(await answers()).toMatchObject({ 'basics.title': 'Automated discharge reminders', 'basics.usesAI': false, 'strat.sponsor': { ...TEST_SPONSOR_ANSWER } });
      expect((await rt.deps.submissionReader.load(id))!.version).toBe(v + 1);
      const written = (await events()).slice(before);
      expect(written).toHaveLength(1);
      expect(written[0]).toMatchObject({ action: 'aiSuggestionsDecided', visibility: 'staff', detail: { viewId: 'round1', ai: { task: 'prefill', batch: true } } });
      const meta = (await rt.deps.submissionReader.load(id))!.extra['answerMeta'] as Record<string, { source?: string; aiDecision?: string }>;
      for (const q of ['basics.title', 'basics.beneficiaries', 'strat.sponsor', 'basics.usesAI']) expect(meta[q], q).toMatchObject({ source: 'ai', aiDecision: 'accepted' });
      for (const s of await rt.deps.aiSuggestions.list(id)) expect(s.decision).toMatchObject({ accepted: true, outcome: 'accepted' });
      // The provenance survives a reload.
      const reload = (await call('submissions.get', 'sam', { params: { id } })).body.view.answers;
      expect(reload['basics.title']).toMatchObject({ provenance: 'Suggested by AI, accepted by you' });
    });

    it('rejects are recorded in the same single transaction; a reject-only batch changes no answer', async () => {
      const { list } = await start();
      const sugs = await list();
      const v = await version();
      const r = await decideAll([{ suggestionId: sidOf(sugs, 'basics.title'), decision: 'reject' }, { suggestionId: sidOf(sugs, 'basics.usesAI'), decision: 'accept' }], v);
      expect(r.status).toBe(200);
      expect(r.body.applied.map((a: { questionId: string; status: string }) => [a.questionId, a.status])).toEqual([['basics.title', 'rejected'], ['basics.usesAI', 'accepted']]);
      expect(await answers()).not.toHaveProperty('basics.title');
      const only = await decideAll([{ suggestionId: sidOf(sugs, 'strat.sponsor'), decision: 'reject' }], r.body.version);
      expect(only.status).toBe(200);
      expect(only.body.applied).toHaveLength(1);
      expect(await answers()).not.toHaveProperty('strat.sponsor');
      const states = Object.fromEntries((await rt.deps.aiSuggestions.list(id)).map((s) => [(s.payload as { questionId: string }).questionId, s.decision?.outcome]));
      expect(states).toMatchObject({ 'basics.title': 'rejected', 'basics.usesAI': 'accepted', 'strat.sponsor': 'rejected' });
    });

    it('applies a parent before its follow-up whatever the order sent, so the follow-up is visible when it lands', async () => {
      const { list } = await start(() =>
        modelAnswer({
          [Q.usesAI]: { value: true, quote: 'We would use AI to pick the best reminder time for each patient.' },
          [Q.aiPurpose]: { value: 'Pick the best reminder time', quote: 'We would use AI to pick the best reminder time for each patient.' },
        }),
      );
      const sugs = await list();
      const v = await version();
      const r = await decideAll([{ suggestionId: sidOf(sugs, 'basics.aiPurpose'), decision: 'accept' }, { suggestionId: sidOf(sugs, 'basics.usesAI'), decision: 'accept' }], v);
      expect(r.status).toBe(200);
      expect(r.body.skipped).toEqual([]);
      expect(await answers()).toMatchObject({ 'basics.usesAI': true, 'basics.aiPurpose': 'Pick the best reminder time' });
      expect(r.body.applied.map((a: { questionId: string }) => a.questionId)).toEqual(['basics.aiPurpose', 'basics.usesAI']);
    });

    it('skips "wouldOverwrite" for an answer the person typed after the suggestion was made, keeps it, leaves that suggestion pending; the same value is not an overwrite', async () => {
      // A job never suggests for a question that is already answered, so the person types after the suggestions exist.
      const { list } = await start(goodResponse);
      const sugs = await list();
      expect((await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.title': 'My own title', 'basics.usesAI': false }, expectedVersion: await version() } })).status).toBe(200);
      const v = await version();
      const r = await decideAll(sugs.map((s) => ({ suggestionId: s.id, decision: 'accept' as const })), v);
      expect(r.status).toBe(200);
      expect(r.body.skipped).toEqual([{ suggestionId: sidOf(sugs, 'basics.title'), reason: 'wouldOverwrite' }]);
      expect(r.body.applied.map((a: { questionId: string }) => a.questionId).sort()).toEqual(['basics.beneficiaries', 'basics.usesAI', 'strat.sponsor']);
      expect((await answers())['basics.title']).toBe('My own title');
      const meta = (await rt.deps.submissionReader.load(id))!.extra['answerMeta'] as Record<string, unknown> | undefined;
      expect(meta?.['basics.title']).toBeUndefined();
      // The typed false for "uses AI" equals the suggestion: applied, but it stays the person's own answer.
      expect(meta?.['basics.usesAI']).toBeUndefined();
      expect((await list()).find((s) => s.questionId === 'basics.title')?.status).toBe('pending');
    });

    it('skips "alreadyDecided" for a decided or replaced suggestion, and for a repeat inside the same batch', async () => {
      const { list } = await start();
      const sugs = await list();
      const title = sidOf(sugs, 'basics.title');
      expect((await call('ai.decideSuggestion', 'sam', { params: { id, sid: title }, body: { decision: 'reject' } })).status).toBe(200);
      const v = await version();
      const usesAi = sidOf(sugs, 'basics.usesAI');
      const r = await decideAll([{ suggestionId: title, decision: 'accept' }, { suggestionId: usesAi, decision: 'accept' }, { suggestionId: usesAi, decision: 'accept' }], v);
      expect(r.status).toBe(200);
      expect(r.body.skipped).toEqual([
        { suggestionId: title, reason: 'alreadyDecided' },
        { suggestionId: usesAi, reason: 'alreadyDecided' },
      ]);
      expect(r.body.applied.map((a: { id: string }) => a.id)).toEqual([usesAi]);
      // A second batch with the same decisions changes nothing and keeps the version.
      const again = await decideAll([{ suggestionId: usesAi, decision: 'accept' }], r.body.version);
      expect(again.status).toBe(200);
      expect(again.body).toMatchObject({ version: r.body.version, applied: [], skipped: [{ suggestionId: usesAi, reason: 'alreadyDecided' }] });
      // A suggestion replaced by a newer run is also "alreadyDecided".
      await call('ai.requestJob', 'sam', { params: { id }, body: { task: 'prefill', narrative: NARRATIVE_WITH_AI } });
      await rt.queue.idle();
      const stale = sidOf(sugs, 'strat.sponsor');
      const replaced = await decideAll([{ suggestionId: stale, decision: 'accept' }], await version());
      expect(replaced.body.skipped).toEqual([{ suggestionId: stale, reason: 'alreadyDecided' }]);
    });

    it('skips "notVisible" for a question hidden once the other accepted answers are applied', async () => {
      await start();
      const [parent, followUp] = await plant([
        { n: 1, questionId: 'basics.usesAI', value: false },
        { n: 2, questionId: 'basics.aiPurpose', value: 'Pick the best reminder time' },
      ]);
      const r = await decideAll([{ suggestionId: followUp!, decision: 'accept' }, { suggestionId: parent!, decision: 'accept' }], await version());
      expect(r.status).toBe(200);
      expect(r.body.skipped).toEqual([{ suggestionId: followUp, reason: 'notVisible' }]);
      expect(r.body.applied.map((a: { id: string }) => a.id)).toEqual([parent]);
      expect(await answers()).not.toHaveProperty('basics.aiPurpose');
      // Left pending: it could still be decided one by one if the parent changes.
      expect((await rt.deps.aiSuggestions.list(id)).find((s) => s.id === followUp)?.decision).toBeUndefined();
    });

    it('skips "notVisible" when the parent is not answered Yes at all (a follow-up alone)', async () => {
      await start(() => modelAnswer({}));
      const [followUp] = await plant([{ n: 1, questionId: 'basics.aiPurpose', value: 'Pick the best reminder time' }]);
      const r = await decideAll([{ suggestionId: followUp!, decision: 'accept' }], await version());
      expect(r.body).toMatchObject({ skipped: [{ suggestionId: followUp, reason: 'notVisible' }], applied: [] });
    });

    it('skips "invalid" for an unknown id, a task this build does not present, and a value that no longer fits', async () => {
      await start(() => modelAnswer({}));
      const [bad, hidden] = await plant([
        { n: 1, questionId: 'basics.usesAI', value: 'maybe' },
        { n: 2, questionId: 'basics.title', value: 'x', task: 'routingFacts' },
      ]);
      const unknown = 'NOPE-001';
      const r = await decideAll([{ suggestionId: unknown, decision: 'accept' }, { suggestionId: bad!, decision: 'accept' }, { suggestionId: hidden!, decision: 'reject' }], await version());
      expect(r.status).toBe(200);
      expect(r.body.skipped).toEqual([
        { suggestionId: unknown, reason: 'invalid' },
        { suggestionId: bad, reason: 'invalid' },
        { suggestionId: hidden, reason: 'invalid' },
      ]);
      expect(r.body.applied).toEqual([]);
      expect(await answers()).not.toHaveProperty('basics.usesAI');
    });

    it('a stale expectedVersion is 409 CONFLICT with currentVersion, and nothing is decided or saved', async () => {
      const { list } = await start();
      const sugs = await list();
      await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': 'typed' }, expectedVersion: 1 } });
      const r = await decideAll(sugs.map((s) => ({ suggestionId: s.id, decision: 'accept' as const })), 1);
      expect(r.status).toBe(409);
      expect(r.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 2 });
      expect(await answers()).not.toHaveProperty('basics.title');
      for (const s of await rt.deps.aiSuggestions.list(id)) expect(s.decision).toBeUndefined();
    });

    it('a batch and a manual save sent with the same version: exactly one succeeds, and a lost batch decides nothing', async () => {
      const { list } = await start();
      for (let round = 0; round < 3; round += 1) {
        const v = await version();
        const pending = (await list()).filter((s) => s.status === 'pending');
        if (pending.length === 0) break;
        const [batch, save] = await Promise.all([
          decideAll(pending.map((s) => ({ suggestionId: s.id, decision: 'accept' as const })), v),
          call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': `typed ${round}` }, expectedVersion: v } }),
        ]);
        expect([batch.status, save.status].sort()).toEqual([200, 409]);
        const statuses = (await list()).map((s) => s.status);
        if (batch.status === 409) {
          expect(batch.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: v + 1 });
          expect(statuses.every((s) => s === 'pending')).toBe(true);
          expect(await answers()).not.toHaveProperty('basics.title');
        } else {
          expect(statuses.every((s) => s === 'accepted')).toBe(true);
          expect(await answers()).toHaveProperty('basics.title');
        }
        expect(await version()).toBe(v + 1);
      }
    });

    it('two batches with the same version: exactly one succeeds', async () => {
      const { list } = await start();
      const sugs = (await list()).map((s) => ({ suggestionId: s.id, decision: 'accept' as const }));
      const v = await version();
      const rs = await Promise.all([decideAll(sugs, v), decideAll(sugs, v), decideAll(sugs, v)]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      expect(await version()).toBe(v + 1);
      expect((await events()).filter((e) => e.action === 'aiSuggestionsDecided')).toHaveLength(1);
    });

    it('a suggestion decided one by one while the batch is being made: that one is skipped as alreadyDecided and the rest apply', async () => {
      const { list } = await start();
      const sugs = await list();
      const title = sidOf(sugs, 'basics.title');
      const real = rt.deps.aiSuggestions;
      let raced = false;
      // The competing decision lands after the batch has read the suggestions and before it writes.
      rt.deps.aiSuggestions = {
        putMany: real.putMany.bind(real),
        decide: real.decide.bind(real),
        supersedePending: real.supersedePending.bind(real),
        retractJob: real.retractJob.bind(real),
        list: async (sid: string) => {
          const items = await real.list(sid);
          if (!raced) {
            raced = true;
            await real.decide(sid, title, { by: 'x', at: '2026-01-05T09:00:00.000Z', accepted: false, outcome: 'rejected' });
          }
          return items;
        },
      };
      const r = await decideAll(sugs.map((s) => ({ suggestionId: s.id, decision: 'accept' as const })), await version());
      rt.deps.aiSuggestions = real;
      expect(r.status).toBe(200);
      expect(r.body.skipped).toEqual([{ suggestionId: title, reason: 'alreadyDecided' }]);
      expect(r.body.applied).toHaveLength(3);
      expect(await answers()).not.toHaveProperty('basics.title');
    });

    it('only the owner decides a prefill: 401, 403 for another submitter, the BA, an admin and a reviewer; 409 WRONG_STAGE for accepts the stage does not allow', async () => {
      const { list } = await start();
      const sugs = (await list()).map((s) => ({ suggestionId: s.id, decision: 'accept' as const }));
      const v = await version();
      expect((await call('ai.decideSuggestionsBatch', undefined, { params: { id }, body: { expectedVersion: v, decisions: sugs } })).status).toBe(401);
      for (const who of ['jamie', 'bea', 'ada', 'dana']) expect((await decideAll(sugs, v, who)).status, who).toBe(403);
      expect((await list()).every((s) => s.status === 'pending')).toBe(true);
      // Once sent, round 1 is no longer the owner's to edit.
      const full = { 'basics.title': 'T', 'strat.problem': 'P', 'basics.description': 'D', 'basics.beneficiaries': 'B', 'strat.sponsor': { ...TEST_SPONSOR_ANSWER }, 'basics.usesAI': false, 'basics.involvesPHI': false };
      const saved = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: full, expectedVersion: v } });
      const sent = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: saved.body.version } });
      expect(sent.status).toBe(200);
      const late = await decideAll(sugs, await version());
      expect(late.status).toBe(409);
      expect(late.body.error.code).toBe('WRONG_STAGE');
      expect((await list()).every((s) => s.status === 'pending')).toBe(true);
    });

    it('400 for an empty batch, more than 50 decisions, a bad decision, a missing version, or an unknown field shape', async () => {
      await start();
      const bad = (body: unknown) => call('ai.decideSuggestionsBatch', 'sam', { params: { id }, body });
      expect((await bad({ expectedVersion: 1, decisions: [] })).status).toBe(400);
      const many = Array.from({ length: 51 }, (_v, i) => ({ suggestionId: `S-${i}`, decision: 'accept' }));
      const tooMany = await bad({ expectedVersion: 1, decisions: many });
      expect(tooMany.status).toBe(400);
      expect(tooMany.body.error.fieldErrors).toHaveProperty('decisions');
      expect((await bad({ expectedVersion: 1, decisions: [{ suggestionId: 'S-1', decision: 'edit' }] })).status).toBe(400);
      expect((await bad({ decisions: [{ suggestionId: 'S-1', decision: 'accept' }] })).status).toBe(400);
      expect((await bad({ expectedVersion: 1, decisions: [{ decision: 'accept' }] })).status).toBe(400);
      const fifty = Array.from({ length: 50 }, (_v, i) => ({ suggestionId: `S-${i}`, decision: 'accept' }));
      const ok = await bad({ expectedVersion: 1, decisions: fifty });
      expect(ok.status).toBe(200);
      expect(ok.body.skipped).toHaveLength(50);
    });

    it('stores no suggestion text or narrative in the history event or the logs', async () => {
      const { list } = await start();
      const sugs = await list();
      await decideAll(sugs.map((s) => ({ suggestionId: s.id, decision: 'accept' as const })), await version());
      const written = JSON.stringify((await events()).filter((e) => e.action === 'aiSuggestionsDecided'));
      expect(written).not.toContain('Automated discharge reminders');
      expect(written).not.toContain('We do not expect');
      expect(JSON.stringify(rt.logger.events)).not.toContain('Automated discharge reminders');
    });
  });
}
