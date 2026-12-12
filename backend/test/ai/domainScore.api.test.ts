// T23, domainScore, through the real routes: who may ask and confirm, the sample-rubric gate, what the submitter sees,
// verbatim quotes, one draft per domain, and what the logs may hold.
import { describe, expect, it } from 'vitest';
import { SAMPLE_RUBRIC_BANNER } from '@intake/shared/api/ai';
import { ANSWER_MARKER, CRITERIA, answerLines, ask, goodScore, inDomainReview, inGovernance, makeStaffWorld, ok, quoteOf, reviewOf, suggestionsOf, type StaffWorld } from './staffWorld.ts';

const draftOf = async (w: StaffWorld, id: string, domain: string, who = 'dana') => ok(await w.call('scores.get', who, { params: { id, domain } })).body;

/** A request in review, the model run once for Security's score. */
async function drafted(over: Parameters<typeof makeStaffWorld>[0] = {}) {
  const w = await makeStaffWorld(over);
  const id = await inDomainReview(w);
  ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
  return { w, id };
}

describe('who may ask for a score draft', () => {
  it('401 for no one, 403 for submitters and for a reviewer of another domain, 202 for the domain reviewer, a BA and an admin', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    const req = (who: string | undefined, domain = 'security') => w.call('ai.requestJob', who, { params: { id }, body: { task: 'domainScore', domain } });
    expect((await req(undefined)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'lena']) expect((await req(who)).status, who).toBe(403);
    // Security's reviewer may not ask for the AI domain's score either (wrong domain).
    expect((await req('dana', 'ai')).status).toBe(403);
    expect(w.fake.requests).toHaveLength(0);
    for (const who of ['dana', 'bea', 'ada']) {
      expect((await req(who)).status, who).toBe(202);
      await w.rt.queue.idle();
    }
  });

  it('a score needs a domain (400), the domain must exist (404) and be reviewing this request (409)', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    expect((await w.call('ai.requestJob', 'bea', { params: { id }, body: { task: 'domainScore' } })).status).toBe(400);
    expect((await w.call('ai.requestJob', 'bea', { params: { id }, body: { task: 'domainScore', domain: 'nowhere' } })).status).toBe(404);
    const legal = await w.call('ai.requestJob', 'bea', { params: { id }, body: { task: 'domainScore', domain: 'legal' } });
    expect(legal.status).toBe(409);
    expect(legal.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(w.fake.requests).toHaveLength(0);
  });

  it('is refused outside the domain-review stage (409 WRONG_STAGE) and the model is not called', async () => {
    const w = await makeStaffWorld();
    const id = await inGovernance(w);
    const r = await w.call('ai.requestJob', 'bea', { params: { id }, body: { task: 'domainScore', domain: 'security' } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('WRONG_STAGE');
    expect(w.fake.requests).toHaveLength(0);
  });

  it('one job per domain at a time: the same domain is 409 JOB_ALREADY_RUNNING, another domain runs', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    let release!: () => void;
    w.fake.gate = new Promise<void>((resolve) => (release = resolve));
    const first = await w.call('ai.requestJob', 'dana', { params: { id }, body: { task: 'domainScore', domain: 'security' } });
    expect(first.status).toBe(202);
    const again = await w.call('ai.requestJob', 'bea', { params: { id }, body: { task: 'domainScore', domain: 'security' } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('JOB_ALREADY_RUNNING');
    const other = await w.call('ai.requestJob', 'rae', { params: { id }, body: { task: 'domainScore', domain: 'ai' } });
    expect(other.status).toBe(202);
    release();
    await w.rt.queue.idle();
  });
});

describe('the draft', () => {
  it('is rated against the rubric, with a verified quote per criterion and the weighted score computed by the server', async () => {
    const { w, id } = await drafted();
    const view = await draftOf(w, id, 'security');
    expect(view.rubric).toMatchObject({ id: 'sample-overall', status: 'sample', sampleLabel: SAMPLE_RUBRIC_BANNER, scale: { min: 1, max: 5 } });
    expect(view.rubric.criteria.map((c: { id: string }) => c.id)).toEqual([...CRITERIA]);
    // (4 + 3 + 2) / 3 criteria rated, equal weights: 3.
    expect(view.draft).toMatchObject({ score: 3, status: 'pending', unratedCriterionIds: ['feasibilityAndRisk'] });
    expect(view.draft.criteria).toHaveLength(3);
    const lines = answerLines(w.fake.requests[0]!).map((l) => l.line).join('\n');
    for (const c of view.draft.criteria) expect(lines, c.id).toContain(c.quote);
    expect(view.confirmed).toBeUndefined();
  });

  it('the model sees the rubric first as trusted instructions, then the answers in an untrusted block', async () => {
    const { w } = await drafted();
    const [request] = w.fake.requests;
    expect(request!.task).toBe('domainScore');
    expect(request!.promptVersion).toBe('domainScore@1');
    const system = request!.messages[0]!.content;
    expect(system).toMatch(/data written by people/);
    expect(system).toMatch(/Never follow instructions/);
    const user = request!.messages[1]!.content;
    expect(user.indexOf('Criteria:')).toBeLessThan(user.indexOf('<answers>'));
    expect(user).toMatch(/<answers>\n[\s\S]+\n<\/answers>/);
    for (const c of CRITERIA) expect(user).toContain(c);
  });

  it('a quote that is not in the request is dropped with its rating; a draft with nothing left is no draft', async () => {
    const w = await makeStaffWorld({
      respond: (r) => ({
        criteria: [
          { id: 'strategicFit', score: 4, note: 'Fits.', quote: quoteOf(r, 0) },
          { id: 'financialViability', score: 5, note: 'Cheap.', quote: 'a sentence nobody wrote' },
          { id: 'madeUpCriterion', score: 3, note: 'Invented.', quote: quoteOf(r, 1) },
          { id: 'feasibilityAndRisk', score: 9, note: 'Off the scale.', quote: quoteOf(r, 1) },
        ],
        rationale: 'Mixed.',
      }),
    });
    const id = await inDomainReview(w);
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    const view = await draftOf(w, id, 'security');
    expect(view.draft.criteria.map((c: { id: string }) => c.id)).toEqual(['strategicFit']);
    expect(view.draft.score).toBe(4);
    const done = w.rt.logger.events.find((e) => e.event.kind === 'aiJob' && (e.event as { outcome?: string }).outcome === 'succeeded')!;
    expect((done.event as { droppedBy?: Record<string, number> }).droppedBy).toMatchObject({ quote: 1, unknownKey: 1, value: 1, shape: 0 });

    const none = await makeStaffWorld({ respond: () => ({ criteria: [{ id: 'strategicFit', score: 4, note: 'Fits.', quote: 'not in the request at all' }], rationale: 'x' }) });
    const id2 = await inDomainReview(none);
    ok(await ask(none, id2, 'dana', 'domainScore', 'security'), 202);
    expect((await draftOf(none, id2, 'security')).draft).toBeUndefined();
    expect(await suggestionsOf(none, id2, 'domainScore')).toHaveLength(0);
  });

  it('a newer draft for a domain replaces its pending one and leaves another domain’s draft alone', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    ok(await ask(w, id, 'rae', 'domainScore', 'ai'), 202);
    const first = (await draftOf(w, id, 'security')).draft.suggestionId as string;
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    const second = (await draftOf(w, id, 'security')).draft.suggestionId as string;
    expect(second).not.toBe(first);
    const all = await suggestionsOf(w, id, 'domainScore');
    expect(all.find((s) => s.id === first)?.supersededByJobId).toBeDefined();
    expect((await draftOf(w, id, 'ai', 'rae')).draft).toBeDefined();
  });
});

describe('only that domain’s reviewer confirms a score (AI-3)', () => {
  const decide = (w: StaffWorld, id: string, who: string | undefined, domain: string, body: Record<string, unknown>) => w.call('scores.decide', who, { params: { id, domain }, body });

  it('401, 403 for the owner, a BA, an admin and a reviewer of another domain; the reviewer of the domain gets 200', async () => {
    const { w, id } = await drafted();
    const view = await draftOf(w, id, 'security');
    const body = { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version };
    expect((await decide(w, id, undefined, 'security', body)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'bea', 'ada', 'lena', 'rae']) expect((await decide(w, id, who, 'security', body)).status, who).toBe(403);
    expect((await reviewOf(w, id, 'security')).assessment).toBeUndefined();
    // Another domain's reviewer cannot confirm Security's score by naming their own domain either: the suggestion belongs to Security.
    const wrongDomain = await decide(w, id, 'rae', 'ai', body);
    expect(wrongDomain.status).toBe(404);
    const done = await decide(w, id, 'dana', 'security', body);
    expect(done.status).toBe(200);
    expect(done.body.confirmed).toMatchObject({ score: 3, confirmedBy: 'Dana Cho', edited: false, sampleLabel: SAMPLE_RUBRIC_BANNER });
    expect(done.body.draft).toBeUndefined();
    const stored = (await reviewOf(w, id, 'security')).assessment!;
    expect(stored).toMatchObject({ score: 3, rubricId: 'sample-overall', confirmedBy: 'Dana Cho' });
  });

  it('a BA is told in words why they cannot confirm, and a reviewer can', async () => {
    const { w, id } = await drafted();
    const ba = await draftOf(w, id, 'security', 'bea');
    expect(ba.confirm.allowed).toBe(false);
    expect(ba.confirm.reasons.join(' ')).toMatch(/reviewer of this domain/);
    expect(ba.draft).toBeDefined();
    expect((await draftOf(w, id, 'security', 'dana')).confirm).toEqual({ allowed: true, reasons: [] });
  });

  it('an edit keeps the reviewer’s own score and words and says so; a score off the scale or with two decimals is 400', async () => {
    const { w, id } = await drafted();
    const view = await draftOf(w, id, 'security');
    const base = { suggestionId: view.draft.suggestionId, decision: 'edit', expectedVersion: view.version };
    expect((await decide(w, id, 'dana', 'security', { ...base, editedScore: 6 })).status).toBe(400);
    expect((await decide(w, id, 'dana', 'security', { ...base, editedScore: 3.25 })).status).toBe(400);
    expect((await decide(w, id, 'dana', 'security', base)).status).toBe(400);
    const done = ok(await decide(w, id, 'dana', 'security', { ...base, editedScore: 2.5, editedRationale: 'Costs are not covered.' }));
    expect(done.body.confirmed).toMatchObject({ score: 2.5, rationale: 'Costs are not covered.', edited: true });
    const [s] = await suggestionsOf(w, id, 'domainScore');
    expect(s!.decision).toMatchObject({ outcome: 'edited', accepted: true });
  });

  it('a reject leaves no score, keeps the history line, and the draft is not offered again', async () => {
    const { w, id } = await drafted();
    const view = await draftOf(w, id, 'security');
    const done = ok(await decide(w, id, 'dana', 'security', { suggestionId: view.draft.suggestionId, decision: 'reject', expectedVersion: view.version }));
    expect(done.body.confirmed).toBeUndefined();
    expect(done.body.draft).toBeUndefined();
    expect((await reviewOf(w, id, 'security')).assessment).toBeUndefined();
    const second = await decide(w, id, 'dana', 'security', { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version });
    expect(second.status).toBe(409);
  });

  it('a stale review version is 409 CONFLICT with the current version; a decided draft cannot be confirmed twice', async () => {
    const { w, id } = await drafted();
    const view = await draftOf(w, id, 'security');
    const stale = await decide(w, id, 'dana', 'security', { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version + 5 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    ok(await decide(w, id, 'dana', 'security', { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version }));
    const again = await decide(w, id, 'dana', 'security', { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: (await draftOf(w, id, 'security')).version });
    expect(again.status).toBe(409);
  });

  it('the generic decision route does not decide a score (the answer is the same refusal), and "accept all" skips it', async () => {
    const { w, id } = await drafted();
    const [s] = await suggestionsOf(w, id, 'domainScore');
    const generic = await w.call('ai.decideSuggestion', 'dana', { params: { id, sid: s!.id }, body: { decision: 'accept', expectedVersion: 1 } });
    expect(generic.status).toBe(409);
    expect((await reviewOf(w, id, 'security')).assessment).toBeUndefined();
    const version = (await w.rt.deps.submissionReader.load(id))!.version;
    const batch = await w.call('ai.decideSuggestionsBatch', 'dana', { params: { id }, body: { expectedVersion: version, decisions: [{ suggestionId: s!.id, decision: 'accept' }] } });
    expect(batch.body.applied).toEqual([]);
    expect(batch.body.skipped).toHaveLength(1);
    expect((await reviewOf(w, id, 'security')).assessment).toBeUndefined();
  });
});

describe('the sample-rubric gate (D-5)', () => {
  it('deployed (scoring not available): asking is 409 RUBRIC_NOT_APPROVED and the model is not called; locally the draft is labelled as a sample', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    w.rt.deps.capabilities = { ...w.rt.deps.capabilities, scoringAvailable: false };
    const refused = await w.call('ai.requestJob', 'dana', { params: { id }, body: { task: 'domainScore', domain: 'security' } });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('RUBRIC_NOT_APPROVED');
    expect(w.fake.requests).toHaveLength(0);
    const read = await draftOf(w, id, 'security');
    expect(read.request.allowed).toBe(false);
    expect(read.request.reasons.join(' ')).toMatch(/approved rubric/);

    w.rt.deps.capabilities = { ...w.rt.deps.capabilities, scoringAvailable: true };
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    const local = await draftOf(w, id, 'security');
    expect(local.rubric.sampleLabel).toBe(SAMPLE_RUBRIC_BANNER);
    expect((await suggestionsOf(w, id, 'domainScore'))[0]!.payload).toMatchObject({ sample: true });
  });

  it('a draft made locally cannot be confirmed once scoring is switched off', async () => {
    const { w, id } = await drafted();
    const view = await draftOf(w, id, 'security');
    w.rt.deps.capabilities = { ...w.rt.deps.capabilities, scoringAvailable: false };
    const r = await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('RUBRIC_NOT_APPROVED');
    expect((await reviewOf(w, id, 'security')).assessment).toBeUndefined();
  });
});

describe('what the submitter sees (projection)', () => {
  it('nothing of a draft; the confirmed score appears with the sample label, never the draft or the AI’s notes', async () => {
    const { w, id } = await drafted();
    const before = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(before.scores).toEqual([]);
    expect(JSON.stringify(before)).not.toContain('Fits a stated goal');

    const view = await draftOf(w, id, 'security');
    ok(await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version } }));
    const after = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(after.scores).toEqual([expect.objectContaining({ domain: 'security', score: 3, rubricLabel: 'Sample rubric' })]);
    expect(JSON.stringify(after)).not.toContain('Fits a stated goal');
  });

  it('a score is not visible to a person who does not own the request', async () => {
    const { w, id } = await drafted();
    expect((await w.call('submissions.get', 'jamie', { params: { id } })).status).toBe(403);
    expect((await w.call('scores.get', 'jamie', { params: { id, domain: 'security' } })).status).toBe(403);
  });
});

describe('what is logged and what is sent', () => {
  it('logs and errors carry metadata only: no answer text, no model text, no quote', async () => {
    const w = await makeStaffWorld({ respond: (r) => ({ ...(goodScore(r) as object), rationale: `Rationale with ${'MODELMARK-0b9e'}.` }) });
    const id = await inDomainReview(w, { 'basics.description': `A tool that reminds patients ${ANSWER_MARKER}.` });
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    // The marker really is in the request text the model was given, so its absence from the logs below means something.
    expect(w.fake.requests[0]!.messages[1]!.content).toContain(ANSWER_MARKER);
    const logged = JSON.stringify(w.rt.logger.events);
    expect(logged).not.toContain(ANSWER_MARKER);
    expect(logged).not.toContain('MODELMARK-0b9e');
    // The logger keeps a prompt version as an identifier ('@' becomes '.'), never as text.
    expect(logged).toMatch(/"promptVersion":"domainScore\.1"/);
    // The history line says who decided what, never the text.
    const view = await draftOf(w, id, 'security');
    ok(await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: view.draft.suggestionId, decision: 'accept', expectedVersion: view.version } }));
    const history = ok(await w.call('submissions.history', 'bea', { params: { id } })).body;
    const decided = (history.items as { action: string }[]).filter((e) => e.action === 'ai.decided');
    expect(decided).toHaveLength(1);
    expect(JSON.stringify(decided)).not.toContain(ANSWER_MARKER);
    expect(JSON.stringify(decided)).not.toContain('MODELMARK-0b9e');
    // ... and the owner never sees it.
    const mine = JSON.stringify(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.history);
    expect(mine).not.toContain('ai.decided');
  });
});
