// QA re-run M2: a confirmed score is flagged when ANY input it was drafted from changes afterwards (the request's answers, that
// IT domain's committed answers, and the set of documents it could read: kind, id, status, never the file name); a confirmed summary
// when the request's answers or any committed IT-domain answer change. Through the real routes. The sign-off hash is not touched.
import { describe, expect, it } from 'vitest';
import type { DocumentKind } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { reqSettings } from '@intake/shared/engine/workflow/doorsFixture';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import { ask, inDomainReview, inGovernance, makeStaffWorld, ok, type StaffWorld } from './staffWorld.ts';

const kinds = [
  { id: 'hecvat', label: 'HECVAT', description: 'A vendor workbook.', acceptedExtensions: ['txt'], templateUrl: null, extractor: 'generic', contact: null },
  { id: 'quote', label: 'Quote', description: 'A quote.', acceptedExtensions: ['txt'], templateUrl: null, extractor: 'generic', contact: null },
] as unknown as DocumentKind[];

/** The Innovation type with one question of Security's own and one of AI's, and a score that may read HECVAT files. */
async function world(): Promise<StaffWorld> {
  const w = await makeStaffWorld();
  const base = w.def;
  const sectionId = base.questions[0]!.sectionId;
  const view = (id: string, q: string) => ({ id, title: id, questionIds: [q], layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } });
  const req = (id: string, domain: string, viewId: string) => ({ id, domain, label: id, purpose: 'Because.', status: 'active', settings: reqSettings({ responsible: ['ba'], openIn: ['domainReview', 'governance'], blocks: { signOff: false, transitionIds: [] } }), contact: null, source: 'test', kind: 'questions', viewId });
  const def = {
    ...base,
    questions: [...base.questions, { id: 'door.sec', sectionId, label: 'Door security', type: 'longText', groups: [1], required: false, scope: 'door' }, { id: 'door.leg', sectionId, label: 'Door legal', type: 'longText', groups: [1], required: false, scope: 'door' }],
    views: [...base.views, view('door.secv', 'door.sec'), view('door.legv', 'door.leg')],
    doorRequirements: [req('security.q', 'security', 'door.secv'), req('ai.q', 'ai', 'door.legv')],
    documentKinds: kinds,
    aiTasks: base.aiTasks.map((c) => (c.kind === 'domainScore' ? { ...c, documentKindIds: ['hecvat'] } : c)),
  } as unknown as Definition;
  await w.rt.deps.definitionStore.publish('innovation', def, base.version, 'Inputs test.', 'system:test');
  return w;
}

const score = async (w: StaffWorld, id: string) => ok(await w.call('scores.get', 'dana', { params: { id, domain: 'security' } })).body;
const summary = async (w: StaffWorld, id: string) => ok(await w.call('summary.get', 'bea', { params: { id } })).body;
const mine = async (w: StaffWorld, id: string) => ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
const staffView = async (w: StaffWorld, id: string) => ok(await w.call('submissions.get', 'bea', { params: { id } })).body;

async function confirmScore(w: StaffWorld, id: string): Promise<void> {
  ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
  const v = await score(w, id);
  ok(await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: v.draft.suggestionId, decision: 'accept', expectedVersion: v.version } }));
}
async function confirmSummary(w: StaffWorld, id: string): Promise<void> {
  ok(await ask(w, id, 'bea', 'committeeSummary'), 202);
  const v = await summary(w, id);
  ok(await w.call('summary.decide', 'bea', { params: { id }, body: { suggestionId: v.draft.suggestionId, decision: 'accept', expectedVersion: v.version } }));
}

/** A committed answer of an IT domain's requirement, typed by the analyst (who is responsible for both requirements). */
async function saveDoor(w: StaffWorld, id: string, requirementId: string, question: string, text: string): Promise<void> {
  const baseRevs = { ...(await w.rt.deps.doors.load(id)).answers.answerRevs };
  ok(await w.call('doors.saveAnswers', 'bea', { params: { id }, body: { requirementId, answers: { [question]: text }, baseRevs, commit: true } }));
}

let n = 0;
async function attach(w: StaffWorld, id: string, kindId: string | undefined, status: AttachmentRecord['status'], displayName = 'notes.txt'): Promise<string> {
  n += 1;
  const rid = `ATT${String(n).padStart(23, '0')}`;
  await w.rt.deps.attachments.put({ id: rid, submissionId: id, blobKey: `attachments/${id}/${rid}`, displayName, contentType: 'text/plain', size: 5, status, uploadedBy: 'oid-sam', uploadedByName: 'Sam Ortiz', uploadedAt: '2026-01-05T09:30:00.000Z', version: 1, ...(kindId ? { documentKindId: kindId } : {}) });
  return rid;
}

describe('a confirmed score also depends on its IT domain’s answers and the documents it could read (M2)', () => {
  it('is flagged for staff and the owner when that IT domain’s committed answer changes, and not when another IT domain’s does', async () => {
    const w = await world();
    const id = await inDomainReview(w);
    await saveDoor(w, id, 'security.q', 'door.sec', 'First security answer.');
    await confirmScore(w, id);
    expect((await score(w, id)).confirmed.outdated).toBe(false);

    await saveDoor(w, id, 'ai.q', 'door.leg', 'A legal answer.');
    expect((await score(w, id)).confirmed.outdated).toBe(false);
    expect((await mine(w, id)).scores[0].outdated).toBeUndefined();

    await saveDoor(w, id, 'security.q', 'door.sec', 'A changed security answer.');
    expect((await score(w, id)).confirmed.outdated).toBe(true);
    expect((await mine(w, id)).scores[0]).toMatchObject({ outdated: true });
    expect((await staffView(w, id)).confirmedOutdated.domains.security).toBe(true);

    await confirmScore(w, id);
    expect((await score(w, id)).confirmed.outdated).toBe(false);
    expect((await mine(w, id)).scores[0].outdated).toBeUndefined();
  });

  it('is flagged when a document of a kind it reads is added, replaced or loses its status; not for another kind, a file name, or a removed file', async () => {
    const w = await world();
    const id = await inDomainReview(w);
    const first = await attach(w, id, 'hecvat', 'clean', 'one.txt');
    await confirmScore(w, id);
    const outdated = async () => (await score(w, id)).confirmed.outdated;
    expect(await outdated()).toBe(false);

    await attach(w, id, 'quote', 'clean');
    await attach(w, id, undefined, 'clean');
    expect(await outdated()).toBe(false);
    const rec = (await w.rt.deps.attachments.listBySubmission(id)).find((a) => a.id === first)!;
    await w.rt.deps.attachments.update({ ...rec, displayName: 'renamed.txt' }, rec.version);
    expect(await outdated()).toBe(false);

    await attach(w, id, 'hecvat', 'clean', 'two.txt');
    expect(await outdated()).toBe(true);
    expect((await mine(w, id)).scores[0]).toMatchObject({ outdated: true });

    await confirmScore(w, id);
    expect(await outdated()).toBe(false);
    const again = (await w.rt.deps.attachments.listBySubmission(id)).find((a) => a.id === first)!;
    await w.rt.deps.attachments.update({ ...again, status: 'infected' }, again.version);
    expect(await outdated()).toBe(true);
  });
});

describe('a confirmed summary also depends on every committed IT-domain answer (M2)', () => {
  it('is flagged for staff and the owner when any IT domain’s committed answer changes; documents do not flag it', async () => {
    const w = await world();
    const id = await inGovernance(w);
    await confirmSummary(w, id);
    expect((await summary(w, id)).confirmed.outdated).toBe(false);

    await attach(w, id, 'hecvat', 'clean');
    expect((await summary(w, id)).confirmed.outdated).toBe(false);

    await saveDoor(w, id, 'ai.q', 'door.leg', 'A legal answer typed after the summary.');
    expect((await summary(w, id)).confirmed.outdated).toBe(true);
    expect((await mine(w, id)).committeeSummaryOutdated).toBe(true);
    expect((await staffView(w, id)).confirmedOutdated.summary).toBe(true);

    await confirmSummary(w, id);
    expect((await summary(w, id)).confirmed.outdated).toBe(false);
    expect((await mine(w, id)).committeeSummaryOutdated).toBeUndefined();
  });
});
