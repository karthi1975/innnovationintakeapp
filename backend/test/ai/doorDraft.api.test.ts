import { describe, expect, it } from 'vitest';
import { decisionViewIds } from '@intake/shared/engine/workflow/index';
import type { Definition } from '@intake/shared/definitions/types';
import { FailingLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { ok } from '../workspace/world.ts';
import { PERSON_MARKER, PLAIN_LABEL, Q, REQUIREMENT, SECRET_MARKER, SOURCE_PLAIN, answerFor, doorDraftWorld } from './doorDraftWorld.ts';

const promptOf = (w: Awaited<ReturnType<typeof doorDraftWorld>>): string => w.fake.requests[0]!.messages.map((m) => m.content).join('\n');

describe('who may ask for a door draft', () => {
  it('only a Responsible actor of that door: 401 for no one, 403 for the owner, another submitter and reviewers of other doors', async () => {
    const w = await doorDraftWorld();
    expect((await w.draft(undefined)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'lena', 'rae']) expect((await w.draft(who)).status, who).toBe(403);
    expect(w.fake.requests).toHaveLength(0);
    const asked = await w.draft('dana');
    expect(asked.status).toBe(202);
    expect(asked.body).toMatchObject({ status: 'queued' });
    await w.rt.queue.idle();
    expect((await w.draft('bea')).status).toBe(202);
  });

  it('a requirement that is not Workable now is 409 with the policy reason, and the model is not called', async () => {
    const w = await doorDraftWorld();
    const r = await w.draft('dana', 'security.draftLater');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('WRONG_STAGE');
    expect(w.fake.requests).toHaveLength(0);
  });

  it('a door the definition does not set up is 409 NOT_CONFIGURED; so is a definition with no doorDraft at all', async () => {
    const w = await doorDraftWorld();
    const other = await w.draft('lena', 'legal.q');
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe('NOT_CONFIGURED');
    const none = await doorDraftWorld({ withConfig: false });
    const r = await none.draft('dana');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('NOT_CONFIGURED');
    expect(none.fake.requests).toHaveLength(0);
  });

  it('the generic routes do not run or decide a door draft', async () => {
    const w = await doorDraftWorld();
    const generic = await w.call('ai.requestJob', 'dana', { params: { id: w.id }, body: { task: 'doorDraft' } });
    expect(generic.status).toBe(400);
    await w.run();
    const [s] = await w.suggestions();
    const viaGeneric = await w.call('ai.decideSuggestion', 'dana', { params: { id: w.id, sid: s!.id }, body: { decision: 'reject' } });
    expect(viaGeneric.status).toBe(404);
  });
});

describe('what the model is sent when the request owner asks (N7)', () => {
  // The owner may read only what the submitter view shows them: a governance answer staff committed before the decision
  // is recorded is not theirs to read, so it must not reach the model on their behalf (the draft would quote it back).
  const GOV = 'GOVMARK-42aa';
  const NOTE = 'NOTEMARK-77bb';
  const staffWrote = (value: string) => ({ value, publishedAt: '2026-01-05T09:00:00.000Z', by: 'Lena Fox' });
  const mutate = (d: Definition): void => {
    const r = d.doorRequirements!.find((x) => x.id === REQUIREMENT)!;
    r.settings = { ...r.settings, responsible: ['submitter', 'reviewer', 'ba'], submitterSees: 'statusAndContent' };
    const decision = d.views.find((v) => decisionViewIds(d).includes(v.id))!;
    d.questions.push({ id: 'req.committeeNote', sectionId: 's1', label: 'Committee conditions text', type: 'longText', groups: [1], required: false });
    decision.questionIds.push('req.committeeNote');
    d.questions.push({ id: 'req.staffNote', sectionId: 's1', label: 'Staff assessment text', type: 'longText', groups: [1], required: false });
  };
  const options = { mutate, visibleAnswers: { 'req.committeeNote': staffWrote(GOV), 'req.staffNote': staffWrote(NOTE) } };

  it('an owner-requested draft carries only what that owner may read: not a governance answer staff committed before the decision; the staff note they may read stays', async () => {
    const w = await doorDraftWorld(options);
    const asked = await w.draft('sam');
    expect(asked.status).toBe(202);
    await w.rt.queue.idle();
    const prompt = promptOf(w);
    expect(prompt).toContain(SOURCE_PLAIN);
    expect(prompt).not.toContain(GOV);
    expect(prompt).toContain(NOTE); // what staff committed and the owner may read stays
  });

  it('a staff-requested draft is unchanged: it carries what staff committed as well', async () => {
    const w = await doorDraftWorld(options);
    await w.draft('dana');
    await w.rt.queue.idle();
    const prompt = promptOf(w);
    expect(prompt).toContain(SOURCE_PLAIN);
    expect(prompt).toContain(GOV);
    expect(prompt).toContain(NOTE);
  });
});

describe('what the model is sent', () => {
  it('only the request answers: not aiExcluded questions, not person answers, and only the door questions it may see', async () => {
    const w = await doorDraftWorld();
    await w.run();
    expect(w.fake.requests).toHaveLength(1);
    const req = w.fake.requests[0]!;
    expect(req.task).toBe('doorDraft');
    expect(req.promptVersion).toBe('doorDraft@1');
    const prompt = promptOf(w);
    expect(prompt).toContain(SOURCE_PLAIN);
    expect(prompt).toContain(PLAIN_LABEL);
    for (const hidden of [SECRET_MARKER, 'Private notes', PERSON_MARKER, 'Who sponsors it?', 'Private door question', 'Who owns the risk?']) expect(prompt, hidden).not.toContain(hidden);
    expect(Object.keys(req.jsonSchema['properties'] as object)).toHaveLength(2);
    // The source block holds exactly the answered, allowed request questions and nothing else (attachments are never read).
    const source = /<answers>\n([\s\S]*?)\n<\/answers>/.exec(prompt)![1]!;
    expect(source.split('\n').sort()).toEqual(
      [`${PLAIN_LABEL}: ${SOURCE_PLAIN}`, 'Is it urgent?: Yes', 'Label of basics.title: A door request', 'Label of basics.usesAI: Yes', 'Label of basics.involvesPHI: Yes'].sort(),
    );
  });

  it('the draft is stored as pending suggestions with a verified quote; a quote that is not in the source is dropped', async () => {
    const w = await doorDraftWorld({
      respond: (r) =>
        answerFor(r, {
          'Summarise the security impact': { value: 'Text reminders', quote: 'reminds patients by text message' },
          'Does it need a fast review?': { value: true, quote: 'the clinic is on fire' },
        }),
    });
    const asked = await w.run();
    const job = await w.call('ai.getJob', 'dana', { params: { id: w.id, jobId: asked.body.jobId } });
    expect(job.body).toMatchObject({ status: 'succeeded', suggestionCount: 1, dropped: 1 });
    const items = await w.suggestions();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ questionId: Q.summary, requirementId: REQUIREMENT, status: 'pending', quote: 'reminds patients by text message' });
  });

  it('a question already answered is given no suggestion', async () => {
    const w = await doorDraftWorld();
    ok(await w.call('doors.saveAnswers', 'dana', { params: { id: w.id }, body: { requirementId: REQUIREMENT, answers: { [Q.summary]: 'Typed by hand' }, baseRevs: {} } }));
    await w.run();
    expect((await w.suggestions()).map((s) => s.questionId)).toEqual([Q.urgent]);
  });

  it('the owner of the request cannot read a draft staff asked for', async () => {
    const w = await doorDraftWorld();
    const asked = await w.run();
    expect((await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: asked.body.jobId } })).status).toBe(404);
    expect((await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items).toEqual([]);
  });
});

describe('deciding a door draft', () => {
  it('accept saves through the door answers with the AI mark, a new revision and a history event without text', async () => {
    const w = await doorDraftWorld();
    await w.run();
    const s = (await w.suggestions()).find((x) => x.questionId === Q.summary)!;
    const r = await w.decide('dana', s.id, { decision: 'accept' });
    expect(r.status).toBe(200);
    expect(r.body.suggestion).toMatchObject({ id: s.id, status: 'accepted' });
    expect(r.body.answerRevs[Q.summary]).toBe(1);
    const state = await w.doorState();
    expect(state.answers.answers[Q.summary]).toBe('Text reminders to patients');
    expect(state.answers.answerMeta[Q.summary]).toMatchObject({ source: 'ai', aiDecision: 'accepted' });
    const events = (await w.rt.deps.submissionReader.history(w.id, { staff: true }, { limit: 200 })).items.filter((e) => e.action === 'door.answersSaved');
    expect(events).toHaveLength(1);
    expect(events[0]!.detail).toMatchObject({ changedQuestionIds: [Q.summary], ai: { suggestionId: s.id, task: 'doorDraft', decision: 'accepted' } });
    expect(JSON.stringify(events)).not.toContain('Text reminders');
    // Deciding again is a clean 409.
    expect((await w.decide('dana', s.id, { decision: 'accept' })).status).toBe(409);
  });

  it('edit saves the person\'s own value (validated) and marks it edited; reject writes nothing', async () => {
    const w = await doorDraftWorld();
    await w.run();
    const [a, b] = await w.suggestions();
    expect((await w.decide('dana', a!.id, { decision: 'edit' })).status).toBe(400);
    const edited = await w.decide('dana', a!.id, { decision: 'edit', editedValue: 'My own wording' });
    expect(edited.status).toBe(200);
    expect(edited.body.suggestion).toMatchObject({ status: 'edited', editedValue: 'My own wording' });
    const rejected = await w.decide('dana', b!.id, { decision: 'reject' });
    expect(rejected.status).toBe(200);
    const state = await w.doorState();
    expect(state.answers.answers[a!.questionId]).toBe('My own wording');
    expect(state.answers.answerMeta[a!.questionId]).toMatchObject({ source: 'ai', aiDecision: 'edited' });
    expect(state.answers.answers[b!.questionId]).toBeUndefined();
    expect((await w.suggestions()).map((s) => s.status).sort()).toEqual(['edited', 'rejected']);
  });

  it('typed text is never overwritten without replaceExisting (409 WOULD_OVERWRITE); with it the answer is replaced', async () => {
    const w = await doorDraftWorld();
    await w.run();
    const s = (await w.suggestions()).find((x) => x.questionId === Q.summary)!;
    ok(await w.call('doors.saveAnswers', 'bea', { params: { id: w.id }, body: { requirementId: REQUIREMENT, answers: { [Q.summary]: 'Typed while the draft was waiting' }, baseRevs: {} } }));
    const refused = await w.decide('dana', s.id, { decision: 'accept' });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('WOULD_OVERWRITE');
    expect((await w.doorState()).answers.answers[Q.summary]).toBe('Typed while the draft was waiting');
    expect((await w.suggestions()).find((x) => x.id === s.id)!.status).toBe('pending');
    const replaced = await w.decide('dana', s.id, { decision: 'accept', replaceExisting: true });
    expect(replaced.status).toBe(200);
    expect((await w.doorState()).answers.answers[Q.summary]).toBe('Text reminders to patients');
  });

  it('a stale revision is a 409 CONFLICT and nothing is saved', async () => {
    const w = await doorDraftWorld();
    await w.run();
    const s = (await w.suggestions()).find((x) => x.questionId === Q.summary)!;
    ok(await w.call('doors.saveAnswers', 'bea', { params: { id: w.id }, body: { requirementId: REQUIREMENT, answers: { [Q.summary]: 'Newer' }, baseRevs: {} } }));
    const r = await w.decide('dana', s.id, { decision: 'accept', baseRev: 0, replaceExisting: true });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('CONFLICT');
    expect((await w.doorState()).answers.answers[Q.summary]).toBe('Newer');
  });

  it('only a Responsible actor decides; the owner and other reviewers are refused (403), and a wrong requirement is 404', async () => {
    const w = await doorDraftWorld();
    await w.run();
    const s = (await w.suggestions())[0]!;
    for (const who of ['sam', 'jamie', 'lena', 'rae']) expect((await w.decide(who, s.id, { decision: 'reject' })).status, who).toBe(403);
    expect((await w.decide(undefined, s.id, { decision: 'reject' })).status).toBe(401);
    expect((await w.decide('dana', s.id, { decision: 'reject' }, 'security.q')).status).toBe(404);
    expect((await w.decide('dana', 'nope', { decision: 'reject' })).status).toBe(404);
    expect((await w.decide('dana', s.id, { decision: 'reject' })).status).toBe(200);
  });
});

describe('when the AI fails', () => {
  it('the job ends failed with a plain cause and the manual path works', async () => {
    const llm = new FailingLlmClient('unavailable');
    const w = await doorDraftWorld({ llm });
    const asked = await w.run();
    const job = await w.call('ai.getJob', 'dana', { params: { id: w.id, jobId: asked.body.jobId } });
    expect(job.body).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    expect(job.body.cause).toMatch(/answer the questions yourself/);
    expect(await w.suggestions()).toEqual([]);
    const saved = await w.call('doors.saveAnswers', 'dana', { params: { id: w.id }, body: { requirementId: REQUIREMENT, answers: { [Q.summary]: 'Typed by hand' }, baseRevs: {} } });
    expect(saved.status).toBe(200);
    expect(saved.body.savedQuestionIds).toEqual([Q.summary]);
    // And a new draft can be asked for once the lock is released.
    expect((await w.draft('dana')).status).toBe(202);
  });

  it('a model that sends rubbish gives invalid_output, not a half-written draft', async () => {
    const w = await doorDraftWorld({ respond: () => 'not an object' });
    const asked = await w.run();
    expect((await w.call('ai.getJob', 'dana', { params: { id: w.id, jobId: asked.body.jobId } })).body).toMatchObject({ status: 'failed', errorCode: 'invalid_output' });
  });
});

describe('what the overview says about asking for a draft (follow-up A)', () => {
  const actionOf = async (w: Awaited<ReturnType<typeof doorDraftWorld>>, who: string, rid: string) => {
    const r = ok(await w.call('doors.get', who, { params: { id: w.id } }));
    return (r.body.requirements as { requirementId: string; actions: Record<string, { allowed: boolean; reasons: string[] }> }[]).find((x) => x.requirementId === rid)?.actions['aiDraft'];
  };

  it('allowed for the responsible person when the door is set up; the same check as the route', async () => {
    const w = await doorDraftWorld();
    expect(await actionOf(w, 'dana', REQUIREMENT)).toEqual({ allowed: true, reasons: [] });
    expect((await w.draft('dana')).status).toBe(202);
  });

  it('not allowed, in words: not open yet, not responsible, not set up for this door', async () => {
    const w = await doorDraftWorld();
    expect(await actionOf(w, 'dana', 'security.draftLater')).toBeUndefined();
    expect((await w.draft('dana', 'security.draftLater')).status).toBe(409);
    // Not set up for this door: the action is left out, so no screen offers a dead button (UX-1); the route still refuses.
    expect(await actionOf(w, 'lena', 'legal.q')).toBeUndefined();
    expect((await w.call('doors.aiDraft', 'lena', { params: { id: w.id, rid: 'legal.q' } })).status).toBe(409);
    const none = await doorDraftWorld({ withConfig: false });
    expect(await actionOf(none, 'dana', REQUIREMENT)).toBeUndefined();
    expect((await none.draft('dana')).status).toBe(409);
    expect(await actionOf(w, 'dana', 'legal.q')).toBeUndefined();
  });

  it('set up but blocked for this person: still there, disabled, with its reason (not hidden)', async () => {
    const w = await doorDraftWorld({ withLegal: true });
    const bystander = await actionOf(w, 'lena', REQUIREMENT);
    expect(bystander?.allowed).toBe(false);
    expect(bystander?.reasons.length).toBeGreaterThan(0);
  });
});

describe('a new draft replaces only the same requirement\'s pending drafts (follow-up B)', () => {
  it('asking for another door\'s draft leaves this door\'s pending suggestions alone; asking again for the same door replaces them', async () => {
    const w = await doorDraftWorld({ withLegal: true });
    await w.run('dana');
    const before = (await w.suggestions()).filter((s) => s.status === 'pending');
    expect(before.length).toBeGreaterThan(0);
    const asked = await w.call('doors.aiDraft', 'lena', { params: { id: w.id, rid: 'legal.q' } });
    expect(asked.status).toBe(202);
    await w.rt.queue.idle();
    expect((await w.suggestions()).filter((s) => s.requirementId === REQUIREMENT && s.status === 'pending')).toHaveLength(before.length);
    await w.run('dana');
    const after = (await w.suggestions()).filter((s) => s.requirementId === REQUIREMENT);
    expect(after.filter((s) => s.status === 'pending')).toHaveLength(before.length);
    expect(after.map((s) => s.id).filter((id) => before.some((b) => b.id === id))).toEqual([]);
  });
});

describe('a door draft reads no attachment (D-59: only a score does)', () => {
  it('no file is opened (the blob store is never touched; the door state may list tags, never bytes) and its text is not sent', async () => {
    const w = await doorDraftWorld();
    const rec = { id: 'ATT00000000000000000000001', submissionId: w.id, blobKey: `attachments/${w.id}/ATT00000000000000000000001`, displayName: 'notes.txt', contentType: 'text/plain', size: 10, status: 'clean' as const, uploadedBy: 'oid-sam', uploadedAt: '2026-01-05T09:30:00.000Z', version: 1, documentKindId: 'hecvat' };
    await w.rt.deps.attachments.put(rec);
    await w.rt.blobs.writeObject(rec.blobKey, new TextEncoder().encode('FILETEXT-93ab'), 'text/plain');
    const touched: string[] = [];
    const spy = <T extends object>(name: string, t: T): T => new Proxy(t, { get: (o, p, r) => { const v = Reflect.get(o, p, r); return typeof v === 'function' ? (...a: unknown[]) => (touched.push(`${name}.${String(p)}`), (v as (...x: unknown[]) => unknown).apply(o, a)) : v; } });
    w.rt.deps.attachments = spy('attachments', w.rt.deps.attachments);
    w.rt.deps.blobs = spy('blobs', w.rt.deps.blobs);
    ok(await w.run(), 202);
    expect(touched.filter((t) => t.startsWith('blobs.'))).toEqual([]);
    expect(touched.filter((t) => t.startsWith('attachments.') && t !== 'attachments.listBySubmission')).toEqual([]);
    expect(promptOf(w)).not.toContain('FILETEXT-93ab');
  });
});
