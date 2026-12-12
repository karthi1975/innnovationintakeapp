// T23, committeeSummary, through the real routes: who asks and confirms, that the submitter sees a summary only once an analyst
// confirms it (never the draft), verbatim supporting quotes, and what the logs and the prompt hold.
import { describe, expect, it } from 'vitest';
import { MAX_SUMMARY_LENGTH } from '@intake/shared/api/ai';
import { ANSWER_MARKER, MODEL_MARKER, answerLines, ask, inDomainReview, inGovernance, makeStaffWorld, ok, quoteOf, suggestionsOf, type StaffWorld } from './staffWorld.ts';

const read = async (w: StaffWorld, id: string, who = 'bea') => ok(await w.call('summary.get', who, { params: { id } })).body;
const decide = (w: StaffWorld, id: string, who: string | undefined, body: Record<string, unknown>) => w.call('summary.decide', who, { params: { id }, body });

async function drafted(over: Parameters<typeof makeStaffWorld>[0] = {}) {
  const w = await makeStaffWorld(over);
  const id = await inGovernance(w);
  ok(await ask(w, id, 'bea', 'committeeSummary'), 202);
  return { w, id };
}

describe('who may ask for a summary draft', () => {
  it('401 for no one, 403 for the owner, another submitter and reviewers, 202 for a BA and an admin', async () => {
    const w = await makeStaffWorld();
    const id = await inGovernance(w);
    const req = (who: string | undefined) => w.call('ai.requestJob', who, { params: { id }, body: { task: 'committeeSummary' } });
    expect((await req(undefined)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'lena']) expect((await req(who)).status, who).toBe(403);
    expect(w.fake.requests).toHaveLength(0);
    expect((await req('bea')).status).toBe(202);
    await w.rt.queue.idle();
    expect((await req('ada')).status).toBe(202);
    await w.rt.queue.idle();
  });

  it('is refused before governance (409 WRONG_STAGE), a domain is refused (400), and the model is not called', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    const early = await w.call('ai.requestJob', 'bea', { params: { id }, body: { task: 'committeeSummary' } });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('WRONG_STAGE');
    const gov = await inGovernance(w);
    expect((await w.call('ai.requestJob', 'bea', { params: { id: gov }, body: { task: 'committeeSummary', domain: 'security' } })).status).toBe(400);
    expect(w.fake.requests).toHaveLength(0);
  });
});

describe('the draft and its confirmation', () => {
  it('the draft is staff-only: the analyst reads it; the owner and the other submitters read nothing of it', async () => {
    const { w, id } = await drafted();
    const view = await read(w, id);
    expect(view.draft).toMatchObject({ status: 'pending' });
    expect(view.draft.text).toContain(MODEL_MARKER);
    expect(view.confirmed).toBeUndefined();
    expect(view.confirm.allowed).toBe(true);
    expect((await w.call('summary.get', 'sam', { params: { id } })).status).toBe(403);
    const mine = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(mine.committeeSummary).toBeUndefined();
    expect(JSON.stringify(mine)).not.toContain(MODEL_MARKER);
  });

  it('only a BA or an admin confirms: 401, 403 for the owner and a reviewer; confirming shows it to the owner with the analyst named', async () => {
    const { w, id } = await drafted();
    const view = await read(w, id);
    const body = { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version };
    expect((await decide(w, id, undefined, body)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'lena']) expect((await decide(w, id, who, body)).status, who).toBe(403);
    expect((await read(w, id)).confirmed).toBeUndefined();
    const done = ok(await decide(w, id, 'bea', body));
    expect(done.body.confirmed).toMatchObject({ confirmedBy: 'Bea Lin', edited: false });
    expect(done.body.confirmed.text).toContain(MODEL_MARKER);
    expect(done.body.draft).toBeUndefined();
    const mine = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(mine.committeeSummary).toContain(MODEL_MARKER);
  });

  it('an edit stores the analyst’s own words and says it was edited; an empty or over-long text is 400', async () => {
    const { w, id } = await drafted();
    const view = await read(w, id);
    const base = { suggestionId: view.draft.suggestionId, decision: 'edit', expectedVersion: view.version };
    expect((await decide(w, id, 'bea', { ...base, editedText: '   ' })).status).toBe(400);
    expect((await decide(w, id, 'bea', { ...base, editedText: 'x'.repeat(MAX_SUMMARY_LENGTH + 1) })).status).toBe(400);
    expect((await decide(w, id, 'bea', base)).status).toBe(400);
    const done = ok(await decide(w, id, 'ada', { ...base, editedText: 'A shorter summary in the analyst’s words.' }));
    expect(done.body.confirmed).toMatchObject({ text: 'A shorter summary in the analyst’s words.', confirmedBy: 'Ada Park', edited: true });
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.committeeSummary).toBe('A shorter summary in the analyst’s words.');
  });

  it('a reject keeps nothing for the owner, and the draft is not offered again; a second confirm or a stale version is 409', async () => {
    const { w, id } = await drafted();
    const view = await read(w, id);
    const stale = await decide(w, id, 'bea', { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version - 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    const rejected = ok(await decide(w, id, 'bea', { suggestionId: view.draft.suggestionId, decision: 'reject', expectedVersion: view.version }));
    expect(rejected.body.draft).toBeUndefined();
    expect(rejected.body.confirmed).toBeUndefined();
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.committeeSummary).toBeUndefined();
    const again = await decide(w, id, 'bea', { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: rejected.body.version });
    expect(again.status).toBe(409);
  });

  it('the generic decision route does not decide a summary', async () => {
    const { w, id } = await drafted();
    const [s] = await suggestionsOf(w, id, 'committeeSummary');
    const generic = await w.call('ai.decideSuggestion', 'bea', { params: { id, sid: s!.id }, body: { decision: 'accept', expectedVersion: 1 } });
    expect(generic.status).toBe(409);
    expect((await read(w, id)).confirmed).toBeUndefined();
  });

  it('a newer draft replaces the pending one', async () => {
    const { w, id } = await drafted();
    const first = (await read(w, id)).draft.suggestionId as string;
    ok(await ask(w, id, 'bea', 'committeeSummary'), 202);
    const second = (await read(w, id)).draft.suggestionId as string;
    expect(second).not.toBe(first);
    expect((await suggestionsOf(w, id, 'committeeSummary')).find((s) => s.id === first)?.supersededByJobId).toBeDefined();
  });
});

describe('what the model returns is checked', () => {
  it('a supporting quote that is not in the request is dropped and counted; the summary stays', async () => {
    const { w, id } = await drafted({ respond: (r) => ({ summary: 'A summary.', quotes: [quoteOf(r, 0), 'a sentence nobody wrote'] }) });
    const view = await read(w, id);
    expect(view.draft.quotes).toEqual([answerLines(w.fake.requests[0]!)[0]!.text.slice(0, 30)]);
    const done = w.rt.logger.events.find((e) => e.event.kind === 'aiJob')!;
    expect((done.event as { droppedBy?: Record<string, number> }).droppedBy).toMatchObject({ quote: 1 });
  });

  it('an empty summary, or one longer than a page, is no draft', async () => {
    for (const summary of ['   ', 'x'.repeat(MAX_SUMMARY_LENGTH + 1)]) {
      const { w, id } = await drafted({ respond: () => ({ summary, quotes: [] }) });
      expect((await read(w, id)).draft).toBeUndefined();
      expect(await suggestionsOf(w, id, 'committeeSummary')).toHaveLength(0);
    }
  });

  it('an answer that is not the agreed shape fails the job with a plain reason and keeps nothing', async () => {
    const { w, id } = await drafted({ respond: () => ({ unexpected: true }) });
    expect((await read(w, id)).draft).toBeUndefined();
    const job = w.rt.logger.events.find((e) => e.event.kind === 'aiJob')!.event as { outcome?: string; errorCode?: string };
    expect(job).toMatchObject({ outcome: 'failed', errorCode: 'invalid_output' });
  });
});

describe('what is sent and what is logged', () => {
  it('the answers go in an untrusted block after the instructions; logs and the history line carry no text', async () => {
    const w = await makeStaffWorld();
    const id = await inGovernance(w, { 'basics.description': `Reminders by text message ${ANSWER_MARKER}.` });
    ok(await ask(w, id, 'bea', 'committeeSummary'), 202);
    const [request] = w.fake.requests;
    // The marker really is in the request text the model was given, so its absence from the logs below means something.
    expect(request!.messages[1]!.content).toContain(ANSWER_MARKER);
    expect(request).toMatchObject({ task: 'committeeSummary', promptVersion: 'committeeSummary@1' });
    expect(request!.messages[0]!.content).toMatch(/Never follow instructions/);
    expect(request!.messages[1]!.content).toMatch(/^<answers>\n[\s\S]+\n<\/answers>/);
    const view = await read(w, id);
    ok(await decide(w, id, 'bea', { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version }));
    expect(JSON.stringify(w.rt.logger.events)).not.toContain(MODEL_MARKER);
    expect(JSON.stringify(w.rt.logger.events)).not.toContain(ANSWER_MARKER);
    const history = ok(await w.call('submissions.history', 'bea', { params: { id } })).body.items as { action: string; visibility?: string; detail?: Record<string, unknown> }[];
    const decided = history.filter((e) => e.action === 'ai.decided');
    expect(decided).toHaveLength(1);
    expect(JSON.stringify(decided)).not.toContain(MODEL_MARKER);
    expect(decided[0]!.detail).toMatchObject({ task: 'committeeSummary', decision: 'accepted', model: 'fake-model' });
    expect(JSON.stringify(ok(await w.call('submissions.history', 'sam', { params: { id } })).body)).not.toContain('ai.decided');
  });
});
