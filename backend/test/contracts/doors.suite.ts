// Door work through the real routes and the store (D07). One suite, run on the in-memory table and on DynamoDB Local, so
// the single-transaction, per-question revision and not-exists guarantees are proved on the real engine too.
import { afterEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { TableDoorRepository } from '../../src/adapters/table/repositories/TableDoorRepository.ts';
import { keys } from '../../src/adapters/table/mappers/keys.ts';
import { makeEvent } from '../helpers/aggregates.ts';
import { ok } from '../workspace/world.ts';
import { makeDoorRequest, makeDoorWorld, PEOPLE_DOORS, type DoorWorld } from './doors.world.ts';

interface Env {
  table: () => Promise<{ table?: ItemTable; dispose: () => Promise<void> }>;
}

// Made-up text that must never reach a log line.
const SECRET_ANSWER = 'Zebra-secret-answer-91';
const SECRET_REASON = 'Waiver-secret-reason-17';
const SECRET_LINK = 'https://example.org/secret-link-33';
const SECRET_PLACE = 'Cabinet-secret-place-58';

export function runDoorsSuite(name: string, env: Env): void {
  describe(`Doors: ${name}`, () => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    async function world(): Promise<DoorWorld> {
      const made = await env.table();
      dispose = made.dispose;
      return makeDoorWorld(made.table);
    }

    const params = (w: DoorWorld, rid?: string, extra: Record<string, string> = {}) => ({ id: w.id, ...(rid ? { rid } : {}), ...extra });
    const get = (w: DoorWorld, who: string | undefined) => w.call('doors.get', who, { params: params(w) });
    const save = (w: DoorWorld, who: string | undefined, body: unknown) => w.call('doors.saveAnswers', who, { params: params(w), body });
    const saveSec = (w: DoorWorld, who: string, answers: Record<string, unknown>, baseRevs: Record<string, number> = {}, commit?: boolean) =>
      save(w, who, { requirementId: 'security.q', answers, baseRevs, ...(commit !== undefined ? { commit } : {}) });
    const form = (w: DoorWorld, who: string | undefined, rid: string, body: unknown) => w.call('doors.externalForm', who, { params: params(w, rid), body });
    const waive = (w: DoorWorld, who: string | undefined, rid: string, body: unknown) => w.call('doors.waive', who, { params: params(w, rid), body });
    const unwaive = (w: DoorWorld, who: string | undefined, rid: string, body: unknown) => w.call('doors.unwaive', who, { params: params(w, rid), body });
    const elsewhere = (w: DoorWorld, who: string | undefined, rid: string, body: unknown) => w.call('doors.recordedElsewhere', who, { params: params(w, rid), body });
    const issue = (w: DoorWorld, who: string | undefined, rid: string, body: unknown) => w.call('doors.issue', who, { params: params(w, rid), body });
    const snaps = (w: DoorWorld, who: string | undefined, rid: string) => w.call('doors.snapshots', who, { params: params(w, rid) });
    const snap = (w: DoorWorld, who: string | undefined, rid: string, n: string) => w.call('doors.snapshot', who, { params: params(w, rid, { n }) });
    const requirement = async (w: DoorWorld, rid: string, who = 'bea') => {
      const r = ok(await get(w, who)).body.requirements.find((x: { requirementId: string }) => x.requirementId === rid);
      if (!r) throw new Error(`no requirement ${rid}`);
      return r;
    };
    const doorEvents = async (w: DoorWorld) => (await w.rt.deps.submissionReader.history(w.id, { staff: true }, { limit: 200 })).items.filter((e) => e.action.startsWith('door.'));

    describe('GET /doors', () => {
      it('refuses no one signed in (401), another submitter (403) and a reviewer of a domain the request is not routed to (403)', async () => {
        const w = await world();
        expect((await get(w, undefined)).status).toBe(401);
        expect((await get(w, 'jamie')).status).toBe(403);
        expect((await get(w, 'rae')).status).toBe(403);
      });

      it('shows staff every requirement in use with its state in words and what they may do, and the owner only what is theirs', async () => {
        const w = await world();
        for (const who of ['bea', 'ada', 'dana', 'lena']) expect((await get(w, who)).status).toBe(200);
        const staff = ok(await get(w, 'bea')).body;
        expect(staff.audience).toBe('staff');
        const later = staff.requirements.find((r: { requirementId: string }) => r.requirementId === 'security.later');
        expect(later).toMatchObject({ state: 'notOpenYet', reason: 'Opens at Stage governance', actions: { saveAnswers: { allowed: false, reasons: ['Opens at Stage governance'] } } });
        expect(staff.requirements.find((r: { requirementId: string }) => r.requirementId === 'security.never')).toMatchObject({ state: 'notApplicable', applicable: false });
        const q = staff.requirements.find((r: { requirementId: string }) => r.requirementId === 'security.q');
        expect(q).toMatchObject({ kind: 'questions', domain: 'security', viewId: 'door.sec', state: 'notStarted', version: 0, actions: { saveAnswers: { allowed: true }, waive: { allowed: true }, unwaive: { allowed: false } } });

        const owner = ok(await get(w, 'sam')).body;
        expect(owner.audience).toBe('submitter');
        const mine = owner.requirements.map((r: { requirementId: string }) => r.requirementId);
        expect(mine).toContain('security.own');
        for (const notMine of ['security.q', 'legal.q', 'security.irq', 'security.doc']) expect(mine).not.toContain(notMine);
        // `security.q` says `status` to the owner; `security.own` and `security.doc` say status and content.
        expect(owner.submitterItems.map((i: { requirementId: string }) => i.requirementId)).toContain('security.q');
        expect(owner.submitterItems.find((i: { requirementId: string }) => i.requirementId === 'security.q')).not.toHaveProperty('content');
      });

      it("an Innovation request, whose definition has no door requirements, gets an empty list and nothing else changes", async () => {
        const w = await world();
        const made = ok(await w.call('submissions.create', 'sam', { body: { typeId: 'innovation' } }), 201);
        const id = made.body.view.id as string;
        const r = ok(await w.call('doors.get', 'sam', { params: { id } }));
        expect(r.body).toEqual({ submissionId: id, audience: 'submitter', requirements: [], answers: {}, answerRevs: {}, answersVersion: 0, submitterItems: [] });
        expect(ok(await w.call('doors.get', 'bea', { params: { id } })).body.requirements).toEqual([]);
        expect(w.rt.deps.doors).toBeDefined();
        expect((await w.call('doors.saveAnswers', 'bea', { params: { id }, body: { requirementId: 'any', answers: {}, baseRevs: {} } })).status).toBe(404);
        // Nothing was written for the doors.
        const state = await w.rt.deps.doors.load(id);
        expect(state.answers.version).toBe(0);
      });
    });

    describe('PATCH /doors/answers', () => {
      it('401 with no one signed in; 403 for another submitter, the wrong role, and a reviewer of another door', async () => {
        const w = await world();
        const body = { requirementId: 'security.q', answers: { 'door.sec': 'x' }, baseRevs: {} };
        expect((await save(w, undefined, body)).status).toBe(401);
        expect((await save(w, 'jamie', body)).status).toBe(403);
        // The owner is not responsible for Security's questions; a BA is not responsible for the owner's.
        expect((await save(w, 'sam', body)).status).toBe(403);
        expect((await save(w, 'bea', { requirementId: 'security.own', answers: { 'door.own': 'x' }, baseRevs: {} })).status).toBe(403);
        expect((await save(w, 'dana', { requirementId: 'security.own', answers: { 'door.own': 'x' }, baseRevs: {} })).status).toBe(403);
        // Wrong door: Legal's reviewer has an open review, but Security's questions are not theirs.
        expect((await save(w, 'lena', body)).status).toBe(403);
        expect((await save(w, 'rae', body)).status).toBe(403);
        expect((await doorEvents(w)).length).toBe(0);
      });

      it('400 for an envelope that is wrong, a question not on the requirement, and an answer that does not fit', async () => {
        const w = await world();
        expect((await save(w, 'dana', { requirementId: 'security.q', answers: { 'door.sec': 'x' } })).status).toBe(400);
        expect((await save(w, 'dana', { requirementId: 'security.q', answers: { 'door.sec': 'x' }, baseRevs: { 'door.sec': -1 } })).status).toBe(400);
        expect((await save(w, 'dana', 'not an object')).status).toBe(400);
        const wrongQuestion = await saveSec(w, 'dana', { 'door.legal': 'x' });
        expect(wrongQuestion.status).toBe(400);
        expect(wrongQuestion.body.error.fieldErrors).toHaveProperty('door.legal');
        const wrongShape = await saveSec(w, 'dana', { 'door.sec': 42 });
        expect(wrongShape.status).toBe(400);
        expect(wrongShape.body.error.fieldErrors['door.sec'][0]).toMatch(/text/i);
        // A requirement with no questions of its own (an outside form) cannot be answered.
        expect((await save(w, 'bea', { requirementId: 'security.irq', answers: {}, baseRevs: {} })).status).toBe(400);
        expect((await save(w, 'bea', { requirementId: 'nope.nope', answers: {}, baseRevs: {} })).status).toBe(404);
        expect((await doorEvents(w)).length).toBe(0);
      });

      it('409 with the reason in words when the requirement cannot be worked now', async () => {
        const w = await world();
        const notOpen = await save(w, 'bea', { requirementId: 'security.later', answers: { 'door.later': 'x' }, baseRevs: {} });
        expect(notOpen.status).toBe(409);
        expect(notOpen.body.error).toMatchObject({ code: 'WRONG_STAGE', message: 'Opens at Stage governance' });
        const never = await save(w, 'bea', { requirementId: 'security.never', answers: { 'door.never': 'x' }, baseRevs: {} });
        expect(never.status).toBe(409);
        expect(never.body.error.message).toBe('Not needed for this request.');
        ok(await waive(w, 'bea', 'security.q', { reason: 'Covered by the vendor review.', expectedVersion: 0 }));
        const waived = await saveSec(w, 'dana', { 'door.sec': 'x' });
        expect(waived.status).toBe(409);
        expect(waived.body.error.message).toBe('Waived: Covered by the vendor review.');
        // Not Workable beats nothing else here: the wrong role is still 403, whatever the state.
        expect((await save(w, 'jamie', { requirementId: 'security.later', answers: {}, baseRevs: {} })).status).toBe(403);
      });

      it('saves, gives the question its first revision, and records ONE history event with ids only', async () => {
        const w = await world();
        const r = ok(await saveSec(w, 'dana', { 'door.sec': SECRET_ANSWER }));
        expect(r.body).toMatchObject({ savedQuestionIds: ['door.sec'], answerRevs: { 'door.sec': 1 }, answersVersion: 1, requirement: { requirementId: 'security.q', state: 'complete' } });
        const events = await doorEvents(w);
        expect(events.map((e) => e.action)).toEqual(['door.answersSaved']);
        expect(events[0]).toMatchObject({ domain: 'security', visibility: 'staff', detail: { requirementId: 'security.q', changedQuestionIds: ['door.sec'], commit: true } });
        expect(JSON.stringify(events[0])).not.toContain(SECRET_ANSWER);
        // Saving the same value again changes nothing: no revision, no event.
        const again = ok(await saveSec(w, 'dana', { 'door.sec': SECRET_ANSWER }, { 'door.sec': 1 }));
        expect(again.body).toMatchObject({ savedQuestionIds: [], answersVersion: 1 });
        expect((await doorEvents(w)).length).toBe(1);
        // security.q is `status`: the owner can never read it, so a staff save is final at once (no commit step).
        expect((await w.rt.deps.doors.load(w.id)).answers.visibleAnswers['door.sec']).toMatchObject({ value: SECRET_ANSWER, by: 'Dana Cho' });
        // The staff-layered case (D-41) is `statusAndContent`: covered in doorsSharedRule.test.ts.
        // A later commit save has nothing pending: no second event.
        ok(await saveSec(w, 'dana', {}, {}, true));
        expect((await doorEvents(w)).map((e) => e.action)).toEqual(['door.answersSaved']);
      });

      it('the owner saves their own requirement, not layered', async () => {
        const w = await world();
        const r = ok(await save(w, 'sam', { requirementId: 'security.own', answers: { 'door.own': 'Our team will run it.' }, baseRevs: {} }));
        expect(r.body.savedQuestionIds).toEqual(['door.own']);
        const state = (await w.rt.deps.doors.load(w.id)).answers;
        expect(state.answers['door.own']).toBe('Our team will run it.');
        expect(state.visibleAnswers).toEqual({});
        // Nothing is layered or pending: no note is kept beside the value.
        expect(state.answerMeta).toEqual({});
      });

      it('409 for a stale question returns the current value of just that question; other questions in the save are not blamed', async () => {
        const w = await world();
        ok(await saveSec(w, 'dana', { 'door.sec': 'Alpha' }));
        const stale = await saveSec(w, 'dev', { 'door.sec': 'Beta', 'door.sec2': 'Gamma' }, { 'door.sec': 0, 'door.sec2': 0 });
        expect(stale.status).toBe(409);
        expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentAnswers: { 'door.sec': 'Alpha' }, currentVersion: 1 });
        expect(Object.keys(stale.body.error.currentAnswers)).toEqual(['door.sec']);
        // Nothing was written, not even the question that did not conflict.
        expect((await w.rt.deps.doors.load(w.id)).answers.answers).toEqual({ 'door.sec': 'Alpha' });
        // With the revision it saw now, the same person saves.
        const fresh = ok(await saveSec(w, 'dev', { 'door.sec': 'Beta', 'door.sec2': 'Gamma' }, { 'door.sec': 1, 'door.sec2': 0 }));
        expect(fresh.body.answerRevs).toEqual({ 'door.sec': 2, 'door.sec2': 1 });
        // A question cleared by the other person reads as null.
        ok(await saveSec(w, 'dana', { 'door.sec2': null }, { 'door.sec2': 1 }));
        const cleared = await saveSec(w, 'dev', { 'door.sec2': 'Delta' }, { 'door.sec2': 1 });
        expect(cleared.status).toBe(409);
        expect(cleared.body.error.currentAnswers).toEqual({ 'door.sec2': null });
      });

      it('two reviewers saving different door questions at the same moment both succeed (and a third, on another requirement)', async () => {
        const w = await world();
        const before = w.transacts();
        const [a, b, c] = await Promise.all([
          saveSec(w, 'dana', { 'door.sec': 'Alpha' }),
          saveSec(w, 'dev', { 'door.sec2': 'Beta' }),
          save(w, 'sam', { requirementId: 'security.own', answers: { 'door.own': 'Gamma' }, baseRevs: {} }),
        ]);
        expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
        const state = (await w.rt.deps.doors.load(w.id)).answers;
        expect(state.answers).toEqual({ 'door.sec': 'Alpha', 'door.sec2': 'Beta', 'door.own': 'Gamma' });
        expect(state.answerRevs).toEqual({ 'door.sec': 1, 'door.sec2': 1, 'door.own': 1 });
        expect(state.version).toBe(3);
        expect(w.transacts() - before).toBeGreaterThanOrEqual(3);
        expect((await doorEvents(w)).length).toBe(3);
      });

      it('a save that loses the race on the item version re-reads and succeeds on its retry', async () => {
        const w = await world();
        const before = w.transacts();
        let rival: { status: number } | undefined;
        w.hook.fn = async () => {
          w.hook.fn = undefined;
          rival = await saveSec(w, 'dev', { 'door.sec2': 'Beta' });
        };
        const mine = await saveSec(w, 'dana', { 'door.sec': 'Alpha' });
        expect(rival?.status).toBe(200);
        expect(mine.status).toBe(200);
        // Mine (lost), the rival's, and mine again, then the review taken by the first saver (D-77 item 6).
        expect(w.transacts() - before).toBe(4);
        expect((await w.rt.deps.doors.load(w.id)).answers.answers).toEqual({ 'door.sec': 'Alpha', 'door.sec2': 'Beta' });
      });

      it('gives up after two retries with a 409, and writes nothing', async () => {
        const w = await world();
        let attempts = 0;
        w.hook.fn = async (ops) => {
          if (!ops.some((o) => o.kind === 'put' && o.item.sk === keys.doorAnswers(w.id).sk)) return;
          attempts += 1;
          // Someone else saves a different question just before each of the caller's writes.
          const state = await w.rt.deps.doors.load(w.id);
          const root = (await w.rt.deps.submissionReader.load(w.id))!;
          await w.rt.deps.doors.putAnswers(root, { state: { ...state.answers, answers: { ...state.answers.answers, 'door.sec2': `n${attempts}` } }, expectedVersion: state.answers.version }, []);
        };
        const r = await saveSec(w, 'dana', { 'door.sec': 'Alpha' });
        expect(r.status).toBe(409);
        expect(r.body.error.code).toBe('CONFLICT');
        w.hook.fn = undefined;
        expect(attempts).toBe(3);
        expect((await w.rt.deps.doors.load(w.id)).answers.answers['door.sec']).toBeUndefined();
      });

      it('a request that moved to another stage in the meantime is not written over (the write is refused and re-judged)', async () => {
        const w = await world();
        w.hook.fn = async () => {
          w.hook.fn = undefined;
          const root = (await w.rt.deps.submissionReader.load(w.id))!;
          await w.rt.deps.submissionWriter.commit({ ...root, stage: 'governance', stageEnteredAt: '2026-02-01T00:00:00.000Z' }, root.version, []);
        };
        // After the retry the request is in governance, where Security's questions are no longer open: 409 with the reason.
        const r = await saveSec(w, 'dana', { 'door.sec': 'Alpha' });
        expect(r.status).toBe(409);
        expect(r.body.error.code).toBe('WRONG_STAGE');
        expect((await w.rt.deps.doors.load(w.id)).answers.version).toBe(0);
      });
    });

    describe('PUT /doors/requirements/{rid}/external-form', () => {
      const good = { statusId: 'completed', reference: 'REQ-100', link: 'https://example.org/forms/REQ-100', notes: 'Submitted by the team.', expectedVersion: 0 };

      it('401, and 403 for another submitter, the wrong role and a reviewer of another door', async () => {
        const w = await world();
        expect((await form(w, undefined, 'security.irq', good)).status).toBe(401);
        expect((await form(w, 'jamie', 'security.irq', good)).status).toBe(403);
        expect((await form(w, 'sam', 'security.irq', good)).status).toBe(403);
        expect((await form(w, 'lena', 'security.irq', good)).status).toBe(403);
        expect((await form(w, 'rae', 'security.irq', good)).status).toBe(403);
      });

      it('400 for a link that is not https, a bad status, a long reference, a wrong kind and an envelope that is wrong', async () => {
        const w = await world();
        for (const link of ['http://example.org/x', 'javascript:alert(1)', 'example.org/x', 'ftp://example.org/x']) {
          const r = await form(w, 'dana', 'security.irq', { ...good, link });
          expect(r.status, link).toBe(400);
          expect(r.body.error.fieldErrors).toHaveProperty('link');
        }
        expect((await form(w, 'dana', 'security.irq', { ...good, statusId: 'bogus' })).status).toBe(400);
        expect((await form(w, 'dana', 'security.irq', { ...good, reference: 'x'.repeat(41) })).status).toBe(400);
        expect((await form(w, 'dana', 'security.irq', { ...good, notes: 'x'.repeat(1001) })).status).toBe(400);
        expect((await form(w, 'dana', 'security.q', good)).status).toBe(400);
        expect((await form(w, 'dana', 'security.irq', { statusId: 'completed' })).status).toBe(400);
        expect((await form(w, 'dana', 'security.irq', { ...good, expectedVersion: -1 })).status).toBe(400);
        expect((await form(w, 'dana', 'nope.nope', good)).status).toBe(404);
        expect((await doorEvents(w)).length).toBe(0);
      });

      it('409 when the form is not open yet, and when the version is stale', async () => {
        const w = await world();
        const early = await form(w, 'dana', 'security.irqLater', good);
        expect(early.status).toBe(409);
        expect(early.body.error).toMatchObject({ code: 'WRONG_STAGE', message: 'Opens at Stage governance' });
        const first = ok(await form(w, 'dana', 'security.irq', good));
        expect(first.body.requirement).toMatchObject({ version: 1, state: 'complete', externalForm: { statusId: 'completed', reference: 'REQ-100', link: 'https://example.org/forms/REQ-100', by: 'Dana Cho' } });
        const stale = await form(w, 'dana', 'security.irq', { ...good, expectedVersion: 0 });
        expect(stale.status).toBe(409);
        expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 1 });
        const second = ok(await form(w, 'bea', 'security.irq', { statusId: 'notStarted', expectedVersion: 1 }));
        expect(second.body.requirement).toMatchObject({ version: 2, state: 'notStarted' });
        expect(second.body.requirement.externalForm).not.toHaveProperty('link');
      });

      it('two writes at the same version give one success and one 409; one history event each, with the status id only', async () => {
        const w = await world();
        const [a, b] = await Promise.all([form(w, 'dana', 'security.irq', { ...good, link: SECRET_LINK }), form(w, 'bea', 'security.irq', { statusId: 'notStarted', expectedVersion: 0 })]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
        const events = await doorEvents(w);
        expect(events.map((e) => e.action)).toEqual(['door.formUpdated']);
        expect(JSON.stringify(events)).not.toContain(SECRET_LINK);
        expect(JSON.stringify(events)).not.toContain('Submitted by the team');
      });
    });

    describe('POST and DELETE /doors/requirements/{rid}/waive', () => {
      it('401; 403 for every role but a BA or an admin (whatever was typed)', async () => {
        const w = await world();
        const body = { reason: 'Not needed for this pilot.', expectedVersion: 0 };
        for (const call of [waive, unwaive]) {
          expect((await call(w, undefined, 'security.q', body)).status).toBe(401);
          for (const who of ['sam', 'jamie', 'dana', 'lena', 'rae']) expect((await call(w, who, 'security.q', body)).status, who).toBe(403);
          expect((await call(w, 'dana', 'security.q', { reason: '', expectedVersion: 0 })).status).toBe(403);
        }
      });

      it('400 for an empty reason (after the role check) and for an envelope that is wrong', async () => {
        const w = await world();
        for (const reason of ['', '   ']) {
          const r = await waive(w, 'bea', 'security.q', { reason, expectedVersion: 0 });
          expect(r.status).toBe(400);
          expect(r.body.error.fieldErrors).toHaveProperty('reason');
        }
        expect((await waive(w, 'bea', 'security.q', { expectedVersion: 0 })).status).toBe(400);
        expect((await waive(w, 'ada', 'security.q', { reason: 'x' })).status).toBe(400);
        ok(await waive(w, 'bea', 'security.q', { reason: 'Covered elsewhere.', expectedVersion: 0 }));
        expect((await unwaive(w, 'bea', 'security.q', { reason: ' ', expectedVersion: 1 })).status).toBe(400);
        expect((await doorEvents(w)).map((e) => e.action)).toEqual(['door.waived']);
      });

      it('waives with a reason and restores it with a reason; each is one event; 409 when the state does not allow it, or the version is stale', async () => {
        const w = await world();
        const nothing = await unwaive(w, 'bea', 'security.q', { reason: 'Back in.', expectedVersion: 0 });
        expect(nothing.status).toBe(409);
        expect(nothing.body.error.message).toBe('This requirement is not waived.');
        const never = await waive(w, 'bea', 'security.never', { reason: 'Nothing to waive.', expectedVersion: 0 });
        expect(never.status).toBe(409);
        expect(never.body.error.message).toMatch(/not needed/i);

        const done = ok(await waive(w, 'bea', 'security.q', { reason: SECRET_REASON, expectedVersion: 0 }));
        expect(done.body.requirement).toMatchObject({ state: 'waived', satisfied: true, complete: false, version: 1, waiver: { reason: SECRET_REASON, by: 'Bea Lin' }, actions: { waive: { allowed: false }, unwaive: { allowed: true } } });
        const twice = await waive(w, 'ada', 'security.q', { reason: 'Again.', expectedVersion: 1 });
        expect(twice.status).toBe(409);
        const stale = await unwaive(w, 'ada', 'security.q', { reason: 'Back in.', expectedVersion: 0 });
        expect(stale.status).toBe(409);
        expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 1 });
        const back = ok(await unwaive(w, 'ada', 'security.q', { reason: 'It is needed after all.', expectedVersion: 1 }));
        expect(back.body.requirement).toMatchObject({ state: 'notStarted', version: 2 });
        expect(back.body.requirement).not.toHaveProperty('waiver');
        const events = await doorEvents(w);
        expect(events.map((e) => e.action)).toEqual(['door.waived', 'door.unwaived']);
        // `security.q` tells the owner its status only: the event is shown to the owner, but not its reason and not who did it.
        expect(events[0]).toMatchObject({ visibility: 'all', reason: SECRET_REASON, detail: { requirementId: 'security.q', reasonVisibleToSubmitter: false, identityVisibleToSubmitter: false } });
      });

      it('a waiver on a requirement the owner may not see stays staff-only', async () => {
        const w = await world();
        ok(await waive(w, 'bea', 'security.later', { reason: 'Staff decision.', expectedVersion: 0 }));
        expect(await doorEvents(w)).toEqual([expect.objectContaining({ action: 'door.waived', visibility: 'staff', detail: { requirementId: 'security.later', reasonVisibleToSubmitter: false } })]);
      });
    });

    describe('what the owner reads in the history of door work (a history event never carries more than the view allows)', () => {
      const sam = async (w: DoorWorld) => {
        const view = ok(await w.call('submissions.get', 'sam', { params: { id: w.id } })).body;
        const history = ok(await w.call('submissions.history', 'sam', { params: { id: w.id } })).body;
        return { view, history, text: JSON.stringify({ view, history }), events: (history.items as { action: string; actor?: string; label: string; reason?: string }[]).filter((e) => e.action.startsWith('door.')) };
      };

      it('nothing: a waiver and its restoring leave no trace for the owner, in the response or in the history', async () => {
        const w = await world();
        ok(await waive(w, 'bea', 'security.later', { reason: SECRET_REASON, expectedVersion: 0 }));
        ok(await unwaive(w, 'bea', 'security.later', { reason: `${SECRET_REASON}-back`, expectedVersion: 1 }));
        const r = await sam(w);
        expect(r.events).toEqual([]);
        expect(r.text).not.toContain(SECRET_REASON);
      });

      it('status: the owner reads that a requirement was waived and restored, with no reason and no staff name', async () => {
        const w = await world();
        ok(await waive(w, 'bea', 'security.q', { reason: SECRET_REASON, expectedVersion: 0 }));
        ok(await unwaive(w, 'bea', 'security.q', { reason: `${SECRET_REASON}-back`, expectedVersion: 1 }));
        const r = await sam(w);
        expect(r.events.map((e) => e.action)).toEqual(['door.waived', 'door.unwaived']);
        expect(r.events[0]!.label).toMatch(/waived/i);
        expect(r.events[1]!.label).toMatch(/restored/i);
        for (const e of r.events) {
          expect(e).not.toHaveProperty('reason');
          expect(e.actor).toBe('Staff');
        }
        expect(r.text).not.toContain(SECRET_REASON);
        expect(r.text).not.toContain('Bea Lin');
      });

      it('statusAndContent: the owner reads the reason too', async () => {
        const w = await world();
        ok(await waive(w, 'bea', 'security.doc', { reason: SECRET_REASON, expectedVersion: 0 }));
        const r = await sam(w);
        expect(r.events).toEqual([expect.objectContaining({ action: 'door.waived', reason: SECRET_REASON })]);
      });

      it('every other door event stays with staff: an external-form note, a place kept elsewhere, its reason and an issued document are never in the owner\u2019s response', async () => {
        const w = await world();
        ok(await form(w, 'dana', 'security.irq', { statusId: 'completed', link: SECRET_LINK, notes: SECRET_ANSWER, expectedVersion: 0 }));
        ok(await elsewhere(w, 'lena', 'legal.doc', { location: SECRET_PLACE, reason: SECRET_REASON, expectedVersion: 0 }));
        ok(await issue(w, 'dana', 'security.doc', { expectedSeq: 0 }), 201);
        ok(await saveSec(w, 'dana', { 'door.sec': SECRET_ANSWER }));
        expect((await doorEvents(w)).map((e) => e.visibility)).toEqual(['staff', 'staff', 'staff', 'staff']);
        const r = await sam(w);
        expect(r.events).toEqual([]);
        for (const secret of [SECRET_LINK, SECRET_ANSWER, SECRET_PLACE, SECRET_REASON]) expect(r.text).not.toContain(secret);
      });
    });

    describe('POST /doors/requirements/{rid}/recorded-elsewhere', () => {
      const good = { location: 'Legal shared drive, contracts folder', reason: 'Uploads are not available here.', expectedVersion: 0 };

      it('401; 403 for another submitter, the wrong role and a reviewer of another door', async () => {
        const w = await world();
        expect((await elsewhere(w, undefined, 'legal.doc', good)).status).toBe(401);
        expect((await elsewhere(w, 'jamie', 'legal.doc', good)).status).toBe(403);
        expect((await elsewhere(w, 'sam', 'legal.doc', good)).status).toBe(403);
        expect((await elsewhere(w, 'dana', 'legal.doc', good)).status).toBe(403);
        expect((await elsewhere(w, 'rae', 'legal.doc', good)).status).toBe(403);
      });

      it('400 for an empty or too long location, an empty reason, a wrong kind and an envelope that is wrong', async () => {
        const w = await world();
        const empty = await elsewhere(w, 'lena', 'legal.doc', { ...good, location: '  ' });
        expect(empty.status).toBe(400);
        expect(empty.body.error.fieldErrors).toHaveProperty('location');
        expect((await elsewhere(w, 'lena', 'legal.doc', { ...good, location: 'x'.repeat(201) })).status).toBe(400);
        const noReason = await elsewhere(w, 'lena', 'legal.doc', { ...good, reason: '' });
        expect(noReason.status).toBe(400);
        expect(noReason.body.error.fieldErrors).toHaveProperty('reason');
        expect((await elsewhere(w, 'lena', 'security.irq', good)).status).toBe(403);
        expect((await elsewhere(w, 'bea', 'security.irq', good)).status).toBe(409);
        expect((await elsewhere(w, 'lena', 'legal.doc', { location: 'x' })).status).toBe(400);
        expect((await doorEvents(w)).length).toBe(0);
      });

      it('409 when the requirement does not allow it, and when the version is stale; otherwise it completes the requirement', async () => {
        const w = await world();
        const no = await elsewhere(w, 'lena', 'legal.noElsewhere', good);
        expect(no.status).toBe(409);
        expect(no.body.error.message).toBe('This requirement cannot be recorded as kept outside the app.');
        const done = ok(await elsewhere(w, 'lena', 'legal.doc', { ...good, location: SECRET_PLACE }));
        expect(done.body.requirement).toMatchObject({ state: 'complete', version: 1, recordedElsewhere: { location: SECRET_PLACE, by: 'Lena Fox' } });
        const stale = await elsewhere(w, 'bea', 'legal.doc', good);
        expect(stale.status).toBe(409);
        expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 1 });
        const events = await doorEvents(w);
        expect(events.map((e) => e.action)).toEqual(['door.recordedElsewhere']);
        expect(JSON.stringify(events)).not.toContain(SECRET_PLACE);
      });
    });

    describe('POST /doors/requirements/{rid}/issue and the snapshots', () => {
      it('401; 403 for another submitter, the wrong role and a reviewer of another door', async () => {
        const w = await world();
        expect((await issue(w, undefined, 'security.doc', { expectedSeq: 0 })).status).toBe(401);
        expect((await issue(w, 'jamie', 'security.doc', { expectedSeq: 0 })).status).toBe(403);
        expect((await issue(w, 'sam', 'security.doc', { expectedSeq: 0 })).status).toBe(403);
        expect((await issue(w, 'lena', 'security.doc', { expectedSeq: 0 })).status).toBe(403);
        expect((await issue(w, 'rae', 'security.doc', { expectedSeq: 0 })).status).toBe(403);
      });

      it('400 for an envelope that is wrong and for a requirement that produces no document', async () => {
        const w = await world();
        expect((await issue(w, 'dana', 'security.doc', { expectedSeq: -1 })).status).toBe(400);
        expect((await issue(w, 'dana', 'security.doc', {})).status).toBe(400);
        expect((await issue(w, 'bea', 'security.q', { expectedSeq: 0 })).status).toBe(400);
        expect((await issue(w, 'bea', 'security.irq', { expectedSeq: 0 })).status).toBe(400);
        expect((await issue(w, 'dana', 'nope.nope', { expectedSeq: 0 })).status).toBe(404);
      });

      it('409 when the version is stale and when the requirement is waived', async () => {
        const w = await world();
        ok(await issue(w, 'dana', 'security.doc', { expectedSeq: 0 }), 201);
        const stale = await issue(w, 'dana', 'security.doc', { expectedSeq: 0 });
        expect(stale.status).toBe(409);
        expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 1 });
        ok(await waive(w, 'bea', 'security.doc', { reason: 'Not issuing this one.', expectedVersion: 0 }));
        const waived = await issue(w, 'dana', 'security.doc', { expectedSeq: 1 });
        expect(waived.status).toBe(409);
        expect(waived.body.error.message).toMatch(/^Waived: /);
      });

      it('issues over committed values only, is out of date when they change, and each version is kept', async () => {
        const w = await world();
        // Nothing answered yet: the section is missing from the document.
        const first = ok(await issue(w, 'dana', 'security.doc', { expectedSeq: 0 }), 201);
        expect(first.body.snapshot).toMatchObject({ seq: 1, issuedBy: 'Dana Cho', definitionVersion: 1, model: { title: 'Review of A door request', missingSectionIds: ['sec-answer'] } });
        expect(JSON.stringify(first.body.snapshot.model)).not.toContain(SECRET_ANSWER);
        expect(first.body.snapshot.model.sections.find((s: { id: string }) => s.id === 'sec-answer')).toMatchObject({ empty: true, guidance: 'Answer the security question.' });
        expect(first.body.requirement).toMatchObject({ state: 'complete', latestSnapshot: { seq: 1 } });

        // Saved (final at once, the owner cannot read this requirement): out of date until issued again.
        ok(await saveSec(w, 'dana', { 'door.sec': SECRET_ANSWER }));
        expect((await requirement(w, 'security.doc')).state).toBe('outOfDate');
        const second = ok(await issue(w, 'bea', 'security.doc', { expectedSeq: 1 }), 201);
        expect(second.body.snapshot.seq).toBe(2);
        expect(second.body.snapshot.model.missingSectionIds).toEqual([]);
        expect(JSON.stringify(second.body.snapshot.model)).toContain(SECRET_ANSWER);
        expect((await requirement(w, 'security.doc')).state).toBe('complete');

        // Later changes never touch what was issued.
        ok(await saveSec(w, 'dana', { 'door.sec': 'Changed.' }, { 'door.sec': 1 }, true));
        const list = ok(await snaps(w, 'bea', 'security.doc'));
        expect(list.body.items.map((s: { seq: number }) => s.seq)).toEqual([2, 1]);
        expect(list.body.items[0]).not.toHaveProperty('model');
        const one = ok(await snap(w, 'bea', 'security.doc', '2'));
        expect(JSON.stringify(one.body.snapshot.model)).toContain(SECRET_ANSWER);
        expect((await doorEvents(w)).filter((e) => e.action === 'door.documentIssued').map((e) => e.detail?.['seq'])).toEqual([1, 2]);
      });

      it('two issues of the same version give one 201 and one 409 (the snapshot is written only if it does not exist)', async () => {
        const w = await world();
        const [a, b] = await Promise.all([issue(w, 'dana', 'security.doc', { expectedSeq: 0 }), issue(w, 'bea', 'security.doc', { expectedSeq: 0 })]);
        expect([a.status, b.status].sort()).toEqual([201, 409]);
        expect(ok(await snaps(w, 'bea', 'security.doc')).body.items.length).toBe(1);
        expect((await doorEvents(w)).filter((e) => e.action === 'door.documentIssued').length).toBe(1);
      });

      it('reads: 401; 403 for another submitter and a reviewer of a domain not routed; the owner reads when the setting says status and content; 404 for a missing version or a requirement that issues nothing', async () => {
        const w = await world();
        ok(await issue(w, 'dana', 'security.doc', { expectedSeq: 0 }), 201);
        for (const route of [(who?: string) => snaps(w, who, 'security.doc'), (who?: string) => snap(w, who, 'security.doc', '1')]) {
          expect((await route(undefined)).status).toBe(401);
          expect((await route('jamie')).status).toBe(403);
          expect((await route('rae')).status).toBe(403);
          for (const who of ['bea', 'ada', 'dana', 'lena', 'sam']) expect((await route(who)).status, who).toBe(200);
        }
        expect((await snap(w, 'bea', 'security.doc', '9')).status).toBe(404);
        expect((await snap(w, 'bea', 'security.doc', '0')).status).toBe(400);
        expect((await snap(w, 'bea', 'security.doc', 'x')).status).toBe(400);
        expect((await snaps(w, 'bea', 'security.q')).status).toBe(404);
        expect((await snaps(w, 'bea', 'nope.nope')).status).toBe(404);
      });
    });

    describe('confirming a carried value', () => {
      it('is refused when there is nothing to confirm, and not combined with a typed answer for the same question', async () => {
        const w = await world();
        const r = await save(w, 'dana', { requirementId: 'security.q', answers: {}, baseRevs: {}, confirmCarried: ['door.sec'] });
        expect(r.status).toBe(400);
        expect(r.body.error.fieldErrors['door.sec'][0]).toMatch(/nothing to confirm/i);
        const both = await save(w, 'dana', { requirementId: 'security.q', answers: { 'door.sec': 'x' }, baseRevs: {}, confirmCarried: ['door.sec'] });
        expect(both.status).toBe(400);
      });
    });

    describe('logs', () => {
      it('carry metadata only: no answer text, no reason, no link, no place, whatever the outcome', async () => {
        const w = await world();
        await saveSec(w, 'dana', { 'door.sec': SECRET_ANSWER });
        await saveSec(w, 'dev', { 'door.sec': `${SECRET_ANSWER}-2` }, { 'door.sec': 0 });
        await saveSec(w, 'dana', { 'door.sec': 42 });
        await form(w, 'dana', 'security.irq', { statusId: 'completed', link: SECRET_LINK, notes: SECRET_ANSWER, expectedVersion: 0 });
        await form(w, 'dana', 'security.irq', { statusId: 'completed', link: `http://${SECRET_LINK}`, expectedVersion: 0 });
        await waive(w, 'bea', 'security.q', { reason: SECRET_REASON, expectedVersion: 0 });
        await waive(w, 'bea', 'security.q', { reason: SECRET_REASON, expectedVersion: 0 });
        await waive(w, 'dana', 'security.q', { reason: SECRET_REASON, expectedVersion: 0 });
        await elsewhere(w, 'lena', 'legal.doc', { location: SECRET_PLACE, reason: SECRET_REASON, expectedVersion: 0 });
        await issue(w, 'dana', 'security.doc', { expectedSeq: 0 });
        await get(w, 'bea');
        const logged = JSON.stringify(w.rt.logger.events);
        expect(w.rt.logger.events.length).toBeGreaterThan(10);
        for (const secret of [SECRET_ANSWER, SECRET_REASON, SECRET_LINK, SECRET_PLACE, 'example.org']) expect(logged).not.toContain(secret);
        expect(w.rt.logger.events.every((e) => e.event.kind === 'request' || e.event.kind === 'conflict' || e.event.kind === 'error')).toBe(true);
        expect(w.rt.logger.events.some((e) => e.event.kind === 'conflict')).toBe(true);
      });
    });

    describe('DoorStore', () => {
      it('door items live beside the request: loading the request is unchanged, and nothing is read for a request with no door state', async () => {
        const w = await world();
        const before = (await w.rt.deps.submissionReader.load(w.id))!;
        ok(await saveSec(w, 'dana', { 'door.sec': 'Alpha' }, {}, true));
        ok(await waive(w, 'bea', 'security.irq', { reason: 'Not this time.', expectedVersion: 0 }));
        ok(await issue(w, 'dana', 'security.doc', { expectedSeq: 0 }), 201);
        const after = (await w.rt.deps.submissionReader.load(w.id))!;
        // The request item and the other review are untouched; the only change is that Dana's first save took the unassigned Security review (D-77 item 6).
        const { domainReviews: afterReviews, ...afterRest } = after;
        const { domainReviews: beforeReviews, ...beforeRest } = before;
        expect(afterRest).toEqual(beforeRest);
        expect(afterReviews.find((r) => r.domain === 'legal')).toEqual(beforeReviews.find((r) => r.domain === 'legal'));
        const { assignee, version, ...securityAfter } = afterReviews.find((r) => r.domain === 'security')!;
        const { version: securityVersionBefore, ...securityBefore } = beforeReviews.find((r) => r.domain === 'security')!;
        expect(securityAfter).toEqual(securityBefore);
        expect(assignee).toMatchObject({ oid: 'oid-dana', name: 'Dana Cho' });
        expect(version).toBe((securityVersionBefore ?? 0) + 1);
        const state = await w.rt.deps.doors.load(w.id);
        expect(state.answers.version).toBe(1);
        expect(state.progress.map((p) => p.requirementId)).toEqual(['security.irq']);
        expect(state.snapshots.map((s) => [s.requirementId, s.seq])).toEqual([['security.doc', 1]]);
        const none = await makeDoorRequest(w.rt);
        expect(await w.rt.deps.doors.load(none.id)).toEqual({ answers: { answers: {}, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 0 }, progress: [], snapshots: [] });
      });

      it('writes are conditioned on the item version, on the request not having moved, and on a snapshot not existing', async () => {
        const w = await world();
        const store = new TableDoorRepository(w.rt.table);
        const root = (await w.rt.deps.submissionReader.load(w.id))!;
        const answers = { answers: { 'door.sec': 'A' }, answerMeta: {}, visibleAnswers: {}, answerRevs: { 'door.sec': 1 }, version: 0 };
        const event = (id: string) => makeEvent(root, { id: `E${id}`.padEnd(26, '0'), action: 'door.answersSaved', visibility: 'staff' });
        const saved = await store.putAnswers(root, { state: answers, expectedVersion: 0 }, [event('1')]);
        expect(saved.version).toBe(1);
        // The same expectation again: the item exists now.
        await expect(store.putAnswers(root, { state: answers, expectedVersion: 0 }, [event('2')])).rejects.toBeInstanceOf(ConflictError);
        const err = await store.putAnswers(root, { state: answers, expectedVersion: 0 }, [event('3')]).catch((e: unknown) => e);
        expect((err as ConflictError).currentVersion).toBe(1);
        // The request moved: refused, though the door item is at the expected version.
        await w.rt.deps.submissionWriter.commit({ ...root, updatedAt: '2026-03-01T00:00:00.000Z' }, root.version, []);
        await expect(store.putAnswers(root, { state: answers, expectedVersion: 1 }, [event('4')])).rejects.toBeInstanceOf(ConflictError);
        // A refused write leaves no event behind.
        expect((await w.rt.deps.submissionReader.history(w.id, { staff: true })).items.filter((e) => e.action === 'door.answersSaved').length).toBe(1);
        // The request's version was never bumped by a door write.
        const fresh = (await w.rt.deps.submissionReader.load(w.id))!;
        expect(fresh.version).toBe(root.version + 1);

        const snapshot = { requirementId: 'security.doc', seq: 1, model: { title: 'T', sections: [], missingSectionIds: [] }, sourceHash: 'h', definitionVersion: 1, issuedBy: { oid: 'oid-dana', name: 'Dana Cho' }, issuedAt: '2026-03-01T00:00:00.000Z' };
        await store.putSnapshot(fresh, snapshot, [event('5')]);
        await expect(store.putSnapshot(fresh, { ...snapshot, sourceHash: 'other' }, [event('6')])).rejects.toBeInstanceOf(ConflictError);
        expect((await store.getSnapshot(w.id, 'security.doc', 1))?.sourceHash).toBe('h');
        await store.putSnapshot(fresh, { ...snapshot, seq: 2 }, []);
        expect((await store.listSnapshots(w.id, 'security.doc')).map((s) => s.seq)).toEqual([2, 1]);
        expect(await store.getSnapshot(w.id, 'security.doc', 3)).toBeNull();
        expect((await store.load(w.id)).snapshots.map((s) => s.seq)).toEqual([2]);
      });

      it('refuses a history event that belongs to another request, and writes nothing', async () => {
        const w = await world();
        const store = new TableDoorRepository(w.rt.table);
        const root = (await w.rt.deps.submissionReader.load(w.id))!;
        const other = await makeDoorRequest(w.rt, PEOPLE_DOORS['sam']!.oid);
        await expect(store.putAnswers(root, { state: { answers: {}, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 0 }, expectedVersion: 0 }, [makeEvent(other)])).rejects.toThrow(/another submission/);
        expect((await store.load(w.id)).answers.version).toBe(0);
      });
    });
  });
}
