// ARCH-approved-sponsors 3.3 and section 6 ("Submission rules"): the server enforces the approved list when answers are
// saved, when a draft is sent and when an AI suggestion is accepted. Keyed on the field type, never on a question id.
import { beforeEach, describe, expect, it } from 'vitest';
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { SponsorRecord } from '@intake/shared/ports/sponsors';
import { apiFor, PEOPLE, ROUND1_COMPLETE } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const ADMIN = { oid: 'oid-ada', name: 'Ada Park' };
const AT = '2026-01-01T00:00:00.000Z';
const input = { name: 'Maria Gomez', email: 'maria.gomez@example.org', department: 'Surgery', title: 'Chief of Surgery', active: true };
const SNAPSHOT = { sponsorId: 'sp1', displayName: 'Maria Gomez', mail: 'maria.gomez@example.org', title: 'Chief of Surgery', department: 'Surgery' };
const forged = { sponsorId: 'sp1', displayName: 'Forged Name', mail: 'forged@example.org', title: 'Forged', department: 'Forged' };
const NO_LONGER = (name: string): string => `${name} is no longer an approved sponsor. Choose another sponsor from the list.`;

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
let qid: string; // the sponsor question, found by its type, not by its id

beforeEach(async () => {
  rt = await buildTestDeps({ people: PEOPLE, testSponsor: false });
  const def = (await rt.deps.definitions.getPublished('innovation'))!;
  qid = def.questions.find((q) => q.type === 'approvedSponsor')!.id;
  call = apiFor(rt.deps);
});

const addSponsor = (over: Partial<typeof input> = {}, id = 'sp1'): Promise<SponsorRecord> => rt.deps.sponsors.create({ ...input, ...over, id }, ADMIN, AT);
const setActive = async (id: string, active: boolean): Promise<void> => {
  const s = (await rt.deps.sponsors.get(id))!;
  await rt.deps.sponsors.update(id, s.version, { name: s.name, email: s.email, department: s.department, title: s.title, active }, ADMIN, AT);
};
const draft = async (): Promise<string> => (await call('submissions.create', 'sam', { body: { typeId: 'innovation' } })).body.view.id as string;
const save = (id: string, answers: Record<string, unknown>, version: number) => call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers, expectedVersion: version } });
const stored = async (id: string) => (await rt.deps.submissionReader.load(id))!;
const withSponsor = (v: unknown): Record<string, unknown> => ({ ...ROUND1_COMPLETE, [qid]: v });
const submit = (id: string, version: number, who = 'sam') => call('submissions.transition', who, { params: { id }, body: { transitionId: 'submit', expectedVersion: version } });

describe('saving answers', () => {
  it('stores the snapshot rebuilt from the record, ignoring the name, email, title and department the client sent', async () => {
    await addSponsor();
    const id = await draft();
    const r = await save(id, { [qid]: forged }, 1);
    expect(r.status).toBe(200);
    expect((await stored(id)).answers[qid]).toEqual(SNAPSHOT);
  });

  it('400 with the field message for an inactive sponsor; nothing is stored', async () => {
    await addSponsor({ active: false });
    const id = await draft();
    const r = await save(id, { [qid]: forged }, 1);
    expect(r.status).toBe(400);
    expect(r.body.error.fieldErrors[qid]).toEqual([NO_LONGER('Forged Name')]);
    const after = await stored(id);
    expect(after.answers[qid]).toBeUndefined();
    expect(after.version).toBe(1);
  });

  it('400 for an id that is not on the list at all', async () => {
    const id = await draft();
    const r = await save(id, { [qid]: { ...forged, sponsorId: 'nobody' } }, 1);
    expect(r.status).toBe(400);
    expect(r.body.error.fieldErrors[qid]).toEqual([NO_LONGER('Forged Name')]);
  });

  it('400 for a typed name with no sponsor id, unless the directory test switch is on', async () => {
    const id = await draft();
    const typed = { displayName: 'Pat Example', manual: true };
    const r = await save(id, { [qid]: typed }, 1);
    expect(r.status).toBe(400);
    expect(r.body.error.fieldErrors[qid]).toEqual(['“Pat Example” is not on the approved list. Choose your sponsor from the list.']);
    rt.deps.capabilities = { ...rt.deps.capabilities, sponsorDirectoryForTesting: true };
    const on = await save(id, { [qid]: typed }, 1);
    expect(on.status).toBe(200);
    expect((await stored(id)).answers[qid]).toEqual(typed);
  });

  it('clearing the answer is always allowed', async () => {
    await addSponsor();
    const id = await draft();
    const a = await save(id, { [qid]: forged }, 1);
    await setActive('sp1', false);
    const cleared = await save(id, { [qid]: null }, a.body.version);
    expect(cleared.status).toBe(200);
    expect((await stored(id)).answers[qid]).toBeUndefined();
  });

  it('sending back the value already stored is not re-judged, so a draft stays editable after its sponsor was removed', async () => {
    await addSponsor();
    const id = await draft();
    const a = await save(id, { [qid]: forged }, 1);
    await setActive('sp1', false);
    const again = await save(id, { [qid]: SNAPSHOT, 'basics.title': 'A new title' }, a.body.version);
    expect(again.status).toBe(200);
    expect((await stored(id)).answers[qid]).toEqual(SNAPSHOT);
  });
});

describe('sending the draft', () => {
  async function ready(): Promise<{ id: string; version: number }> {
    await addSponsor();
    const id = await draft();
    const r = await save(id, withSponsor(forged), 1);
    expect(r.status).toBe(200);
    return { id, version: r.body.version as number };
  }

  it('is allowed while the sponsor is active', async () => {
    const { id, version } = await ready();
    expect((await submit(id, version)).status).toBe(200);
  });

  it('is blocked with the reason the check page shows when the sponsor became inactive after saving; reactivating unblocks it', async () => {
    const { id, version } = await ready();
    await setActive('sp1', false);
    const view = await call('submissions.get', 'sam', { params: { id } });
    const action = view.body.actions.find((a: { transitionId: string }) => a.transitionId === 'submit');
    expect(action).toMatchObject({ allowed: false, code: 'REQUIREMENT_UNMET' });
    expect(action.reasons).toContain(NO_LONGER('Maria Gomez'));

    const r = await submit(id, version);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(r.body.error.blockedBy).toContain(NO_LONGER('Maria Gomez'));
    expect((await stored(id)).stage).toBe('draft');

    await setActive('sp1', true);
    expect((await submit(id, version)).status).toBe(200);
  });

  it('is blocked for a typed name with no id (a draft from before the list), unless the switch is on', async () => {
    const id = await draft();
    rt.deps.capabilities = { ...rt.deps.capabilities, sponsorDirectoryForTesting: true };
    const saved = await save(id, withSponsor({ displayName: 'Pat Example', manual: true }), 1);
    expect(saved.status).toBe(200);
    rt.deps.capabilities = { ...rt.deps.capabilities, sponsorDirectoryForTesting: undefined };
    const r = await submit(id, saved.body.version);
    expect(r.status).toBe(409);
    expect(r.body.error.blockedBy).toContain('“Pat Example” is not on the approved list. Choose your sponsor from the list.');
  });

  it('a request already sent is not changed, and replying to an analyst is not blocked', async () => {
    const { id, version } = await ready();
    const sent = await submit(id, version);
    expect(sent.status).toBe(200);
    await setActive('sp1', false);
    expect((await stored(id)).answers[qid]).toEqual(SNAPSHOT);
    const asked = await call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', expectedVersion: sent.body.submission.version, reason: 'Which units would pilot this?', askedQuestionIds: ['basics.beneficiaries'] } });
    expect(asked.status).toBe(200);
    const view = await call('submissions.get', 'sam', { params: { id } });
    const answered = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'Med-surg 4 East first.' }, expectedVersion: view.body.version } });
    expect(answered.status).toBe(200);
    const reply = answered.body.actions.find((a: { transitionId: string }) => a.transitionId === 'respondInfo');
    expect(reply, JSON.stringify(reply)).toMatchObject({ allowed: true });
    const r = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: answered.body.version } });
    expect(r.status).toBe(200);
  });
});

describe('accepting an AI suggestion', () => {
  async function suggest(id: string, value: AnswerValue, sid = 'J1-001'): Promise<void> {
    await rt.deps.aiSuggestions.putMany([{ id: sid, submissionId: id, jobId: 'J1', task: 'prefill', payload: { questionId: qid, value, quote: 'Dr Maria Gomez' }, verified: true }]);
  }
  const decide = (id: string, body: Record<string, unknown>, sid = 'J1-001') => call('ai.decideSuggestion', 'sam', { params: { id, sid }, body });
  const decideOf = async (id: string, sid = 'J1-001') => (await rt.deps.aiSuggestions.list(id)).find((s) => s.id === sid)?.decision;

  it('an active sponsor is stored as the server snapshot, not as the suggestion carried it', async () => {
    await addSponsor();
    const id = await draft();
    await suggest(id, forged as AnswerValue);
    const r = await decide(id, { decision: 'accept', expectedVersion: 1 });
    expect(r.status).toBe(200);
    expect((await stored(id)).answers[qid]).toEqual(SNAPSHOT);
  });

  it('an inactive sponsor is refused with the field message and the suggestion stays undecided', async () => {
    await addSponsor({ active: false });
    const id = await draft();
    await suggest(id, forged as AnswerValue);
    const r = await decide(id, { decision: 'accept', expectedVersion: 1 });
    expect(r.status).toBe(400);
    expect(r.body.error.fieldErrors[qid]).toEqual([NO_LONGER('Forged Name')]);
    expect(await decideOf(id)).toBeUndefined();
    expect((await stored(id)).answers[qid]).toBeUndefined();
  });

  it('Accept all stores the snapshot for an active sponsor and skips (invalid) an inactive one', async () => {
    await addSponsor();
    await addSponsor({ name: 'Riley Stone', email: 'riley.stone@example.org', active: false }, 'sp2');
    const id = await draft();
    await suggest(id, forged as AnswerValue);
    const ok = await call('ai.decideSuggestionsBatch', 'sam', { params: { id }, body: { expectedVersion: 1, decisions: [{ suggestionId: 'J1-001', decision: 'accept' }] } });
    expect(ok.status).toBe(200);
    expect(ok.body.skipped).toEqual([]);
    expect((await stored(id)).answers[qid]).toEqual(SNAPSHOT);

    const id2 = await draft();
    await suggest(id2, { ...forged, sponsorId: 'sp2', displayName: 'Riley Stone' } as AnswerValue, 'J1-002');
    const bad = await call('ai.decideSuggestionsBatch', 'sam', { params: { id: id2 }, body: { expectedVersion: 1, decisions: [{ suggestionId: 'J1-002', decision: 'accept' }] } });
    expect(bad.status).toBe(200);
    expect(bad.body.skipped).toEqual([{ suggestionId: 'J1-002', reason: 'invalid' }]);
    expect((await stored(id2)).answers[qid]).toBeUndefined();
    expect(await decideOf(id2, 'J1-002')).toBeUndefined();
  });
});
