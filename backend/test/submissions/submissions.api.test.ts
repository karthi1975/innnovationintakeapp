import { beforeEach, describe, expect, it } from 'vitest';
import { projectForSubmitter } from '@intake/shared/policy/project';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { apiFor, PEOPLE, ROUND1_COMPLETE } from '../helpers/api.ts';
import { makeAggregate } from '../helpers/aggregates.ts';

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;

beforeEach(async () => {
  rt = await buildTestDeps({ people: PEOPLE });
  call = apiFor(rt.deps);
});

async function newDraft(who = 'sam', typeId = 'innovation') {
  const r = await call('submissions.create', who, { body: { typeId } });
  return r;
}
const idOf = (r: { body: { view?: { id: string }; submission?: { id: string } } }): string => (r.body.view ?? r.body.submission)!.id;

async function fillRound1(id: string, who = 'sam', version = 1, answers: Record<string, unknown> = ROUND1_COMPLETE) {
  return call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'round1', answers, expectedVersion: version } });
}

async function submitted(who = 'sam') {
  const d = await newDraft(who);
  const id = idOf(d);
  const s = await fillRound1(id, who);
  const t = await call('submissions.transition', who, { params: { id }, body: { transitionId: 'submit', expectedVersion: s.body.version } });
  return { id, t };
}

describe('create', () => {
  it('401 without a person; creates a draft pinned to the published definition, with one history event and the byUser index', async () => {
    expect((await call('submissions.create', undefined, { body: { typeId: 'innovation' } })).status).toBe(401);
    const r = await newDraft();
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ audience: 'submitter', version: 1, definitionVersion: 1, view: { typeId: 'innovation', stage: { id: 'draft' } } });
    expect(r.body.view.reference).toBeUndefined();
    const id = idOf(r);
    const events = await rt.deps.submissionReader.history(id, { staff: true });
    expect(events.items.map((e) => e.action)).toEqual(['created']);
    const mine = await rt.deps.submissionReader.listByUser(PEOPLE['sam']!.oid);
    expect(mine.items.map((i) => i.id)).toEqual([id]);
    expect(r.body.actions.find((a: { transitionId: string }) => a.transitionId === 'submit')).toMatchObject({ allowed: false, code: 'REQUIREMENT_UNMET' });
    expect(r.body.editableViewIds).toEqual(['round1']);
  });

  it('409 TYPE_NOT_AVAILABLE for a type with no published definition; 404 for an unknown type; 400 for a bad body', async () => {
    // The eight domain types are published on seed, so the unpublished type is one added to the catalog here.
    await rt.deps.definitionStore.putCatalogEntry(
      { id: 'facilities', label: 'Facilities', description: 'Not available yet.', referencePrefix: 'FAC', order: 10, publishedVersion: null, version: 1 },
      null,
    );
    const legal = await newDraft('sam', 'facilities');
    expect(legal.status).toBe(409);
    expect(legal.body.error.code).toBe('TYPE_NOT_AVAILABLE');
    expect((await newDraft('sam', 'nope')).status).toBe(404);
    const bad = await call('submissions.create', 'sam', { body: {} });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fieldErrors).toHaveProperty('typeId');
    expect(await rt.deps.submissionReader.listByUser(PEOPLE['sam']!.oid)).toMatchObject({ items: [] });
  });
});

describe('list mine', () => {
  it('lists only my requests, newest first, paged, with stage labels', async () => {
    const a = idOf(await newDraft('sam'));
    const b = idOf(await newDraft('sam'));
    const c = idOf(await newDraft('sam'));
    await newDraft('jamie');
    const page1 = await call('submissions.listMine', 'sam', { query: { scope: 'mine', limit: '2' } });
    expect(page1.status).toBe(200);
    expect(page1.body.items.map((i: { id: string }) => i.id)).toEqual([c, b]);
    expect(page1.body.items[0]).toMatchObject({ stage: { id: 'draft', label: 'Draft' }, typeId: 'innovation' });
    expect(page1.body.cursor).toBeTruthy();
    const page2 = await call('submissions.listMine', 'sam', { query: { limit: '2', cursor: page1.body.cursor } });
    expect(page2.body.items.map((i: { id: string }) => i.id)).toEqual([a]);
    expect(page2.body.cursor).toBeUndefined();
    expect((await call('submissions.listMine', undefined)).status).toBe(401);
    expect((await call('submissions.listMine', 'sam', { query: { limit: '0' } })).status).toBe(400);
  });

  it('a page link that is damaged or made up is a 400, not a server fault (S8)', async () => {
    await newDraft('sam');
    await newDraft('sam');
    for (const cursor of ['%%%', Buffer.from('{"nope":1}').toString('base64url'), Buffer.from('not json').toString('base64url')]) {
      const r = await call('submissions.listMine', 'sam', { query: { limit: '1', cursor } });
      expect(r.status, cursor).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
  });

  it('carries a total of all my requests, equal to what paging to the end returns; limit is 1 to 50 (D-52)', async () => {
    for (let i = 0; i < 7; i += 1) await newDraft('sam');
    await newDraft('jamie');
    const first = await call('submissions.listMine', 'sam', { query: { limit: '3' } });
    expect(first.body.total).toBe(7);
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const r = await call('submissions.listMine', 'sam', { query: { limit: '3', ...(cursor ? { cursor } : {}) } });
      expect(r.body.total).toBe(7);
      seen.push(...r.body.items.map((i: { id: string }) => i.id));
      cursor = r.body.cursor;
    } while (cursor);
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    expect((await call('submissions.listMine', 'jamie')).body.total).toBe(1);
    expect((await call('submissions.listMine', 'sam', { query: { limit: '50' } })).status).toBe(200);
    expect((await call('submissions.listMine', 'sam', { query: { limit: '51' } })).status).toBe(400);
    const none = await call('submissions.listMine', 'bea');
    expect(none.body).toMatchObject({ items: [], total: 0 });
  });
});

describe('get', () => {
  it('a submitter can never read another person’s request: 403, and 404 only when it does not exist', async () => {
    const id = idOf(await newDraft('sam'));
    const other = await call('submissions.get', 'jamie', { params: { id } });
    expect(other.status).toBe(403);
    expect(JSON.stringify(other.body)).not.toContain('Sam Ortiz');
    expect(JSON.stringify(other.body)).not.toContain('Automated');
    expect((await call('submissions.get', 'jamie', { params: { id: 'NOPE' } })).status).toBe(404);
    expect((await call('submissions.get', undefined, { params: { id } })).status).toBe(401);
    expect((await call('submissions.get', 'dana', { params: { id } })).status).toBe(403);
    for (const route of ['submissions.history'] as const) expect((await call(route, 'jamie', { params: { id } })).status).toBe(403);
  });

  it('the submitter GET contains only the projection: none of the withheld fields', async () => {
    const agg: SubmissionAggregate = makeAggregate({
      id: 'WITHHELD0000000000000000001',
      stage: 'assessment',
      previousStage: 'triage',
      reference: 'INN-2026-0042',
      submitter: { oid: PEOPLE['sam']!.oid, name: 'Sam Ortiz', email: 'sam@example.test' },
      assignee: { oid: 'oid-secret-assignee', name: 'Bea Lin' },
      title: 'Visible title',
      answers: { 'basics.title': 'Visible title', 'clin.safety': 'STAFF TYPING IN PROGRESS', 'basics.involvesPHI': true },
      extra: {
        visibleAnswers: {},
        answerMeta: { 'clin.safety': { pendingPublish: true } },
        followUps: [{ id: 'fu.1', label: 'Pending proposal', type: 'longText', status: 'approved' }],
        secretField: 'AI-JOB-DETAIL',
        committeeSummary: { text: 'UNCONFIRMED SUMMARY DRAFT' },
      },
      domainReviews: [
        { domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z', assignee: { oid: 'oid-reviewer', name: 'Dana Cho', at: '2026-01-05T09:00:00.000Z' } },
      ],
    });
    await rt.deps.submissionWriter.create(agg, []);
    const r = await call('submissions.get', 'sam', { params: { id: agg.id } });
    expect(r.status).toBe(200);
    expect(r.body.audience).toBe('submitter');
    const text = JSON.stringify(r.body);
    for (const secret of ['STAFF TYPING IN PROGRESS', 'AI-JOB-DETAIL', 'UNCONFIRMED SUMMARY DRAFT', 'Pending proposal', 'oid-secret-assignee', 'oid-reviewer']) {
      expect(text, secret).not.toContain(secret);
    }
    expect(Object.keys(r.body).sort()).toEqual(['actions', 'audience', 'decisionSeen', 'definitionVersion', 'editableViewIds', 'version', 'view']);
    for (const key of ['answerMeta', 'visibleAnswers', 'extra', 'followUps', 'misrouteFlags', 'submitter', 'previousStage']) expect(r.body.view).not.toHaveProperty(key);
    const def = (await rt.deps.definitions.getPublished('innovation'))!;
    const ws = (await import('../../src/usecases/submissions/workflowSubmission.ts')).toWorkflowSubmission(agg);
    const expected = projectForSubmitter(def, PEOPLE['sam']!, { submission: ws, history: [], attachments: [] });
    expect(expected.ok && r.body.view).toEqual(JSON.parse(JSON.stringify(expected.ok ? expected.view : null)));
  });

  it('staff get the full record: a BA, an admin, and a reviewer of a domain opened on the request; not another domain’s reviewer', async () => {
    const agg = makeAggregate({
      id: 'STAFFVIEW00000000000000001',
      stage: 'domainReview',
      previousStage: 'assessment',
      submitter: { oid: PEOPLE['sam']!.oid, name: 'Sam Ortiz', email: 'sam@example.test' },
      answers: { 'clin.safety': 'STAFF TYPING IN PROGRESS' },
      domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }],
    });
    await rt.deps.submissionWriter.create(agg, []);
    for (const who of ['bea', 'ada', 'dana']) {
      const r = await call('submissions.get', who, { params: { id: agg.id } });
      expect(r.status, who).toBe(200);
      expect(r.body.audience).toBe('staff');
      expect(r.body.submission.answers['clin.safety']).toBe('STAFF TYPING IN PROGRESS');
    }
    expect((await call('submissions.get', 'lena', { params: { id: agg.id } })).status).toBe(403);
  });
});

describe('history', () => {
  it('the submitter sees only events marked for them; staff see everything', async () => {
    const id = idOf(await newDraft('sam'));
    await fillRound1(id);
    const mine = await call('submissions.history', 'sam', { params: { id } });
    expect(mine.status).toBe(200);
    expect(mine.body.audience).toBe('submitter');
    expect(mine.body.items.map((e: { action: string }) => e.action)).toEqual(['created']);
    const staff = await call('submissions.history', 'bea', { params: { id } });
    expect(staff.body.audience).toBe('staff');
    expect(staff.body.items.map((e: { action: string }) => e.action)).toEqual(['created', 'answersSaved']);
    const paged = await call('submissions.history', 'bea', { params: { id }, query: { limit: '1' } });
    expect(paged.body.items).toHaveLength(1);
    expect(paged.body.cursor).toBeTruthy();
  });

  it('carries a total of the entries the caller may see, equal to what paging to the end returns; limit is 1 to 50 (D-52)', async () => {
    const id = idOf(await newDraft('sam'));
    let version = 1;
    for (let i = 0; i < 4; i += 1) {
      const saved = await fillRound1(id, 'sam', version, { ...ROUND1_COMPLETE, 'basics.title': `Title ${i}` });
      version = saved.body.version;
    }
    const pageAll = async (who: string): Promise<{ total: number; seen: number }> => {
      let seen = 0;
      let total: number;
      let cursor: string | undefined;
      do {
        const r = await call('submissions.history', who, { params: { id }, query: { limit: '2', ...(cursor ? { cursor } : {}) } });
        expect(r.status).toBe(200);
        total = r.body.total;
        seen += r.body.items.length;
        cursor = r.body.cursor;
      } while (cursor);
      return { total, seen };
    };
    const staff = await pageAll('bea');
    expect(staff.total).toBe(5);
    expect(staff.seen).toBe(5);
    const mine = await pageAll('sam');
    expect(mine.total).toBe(mine.seen);
    expect(mine.total).toBe(1);
    expect(mine.total).toBeLessThan(staff.total);
    expect((await call('submissions.history', 'sam', { params: { id }, query: { limit: '50' } })).status).toBe(200);
    expect((await call('submissions.history', 'sam', { params: { id }, query: { limit: '51' } })).status).toBe(400);
    expect((await call('submissions.history', 'jamie', { params: { id } })).status).toBe(403);
  });
});

describe('save answers', () => {
  it('saves one or more answers per call, follows the title, and writes exactly one history event per write', async () => {
    const id = idOf(await newDraft('sam'));
    const one = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.title': 'My idea' }, expectedVersion: 1 } });
    expect(one.status).toBe(200);
    expect(one.body).toMatchObject({ version: 2, savedQuestionIds: ['basics.title'], title: 'My idea' });
    const two = await call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'round1', answers: { 'strat.problem': 'A real need.', 'basics.usesAI': true }, expectedVersion: 2 },
    });
    expect(two.body.version).toBe(3);
    const got = await call('submissions.get', 'sam', { params: { id } });
    expect(got.body.view.answers).toMatchObject({ 'basics.title': { value: 'My idea' }, 'strat.problem': { value: 'A real need.' }, 'basics.usesAI': { value: true } });
    const events = await rt.deps.submissionReader.history(id, { staff: true });
    expect(events.items.map((e) => e.action)).toEqual(['created', 'answersSaved', 'answersSaved']);
    const mine = await rt.deps.submissionReader.listByUser(PEOPLE['sam']!.oid);
    expect(mine.items[0]?.title).toBe('My idea');
  });

  it('a clear (null) removes the answer; a save that changes nothing writes nothing', async () => {
    const id = idOf(await newDraft('sam'));
    await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': 'x' }, expectedVersion: 1 } });
    const same = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': 'x' }, expectedVersion: 2 } });
    expect(same.body).toMatchObject({ version: 2, savedQuestionIds: [] });
    const cleared = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': null }, expectedVersion: 2 } });
    expect(cleared.body.version).toBe(3);
    const got = await call('submissions.get', 'sam', { params: { id } });
    expect(got.body.view.answers).not.toHaveProperty('basics.description');
    expect((await rt.deps.submissionReader.history(id, { staff: true })).items).toHaveLength(3);
  });

  it('400 with plain-language fieldErrors per question; nothing is saved when one value is bad', async () => {
    const id = idOf(await newDraft('sam'));
    const r = await call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'round1', answers: { 'basics.title': 'x'.repeat(200), 'basics.usesAI': 'maybe', 'nope.question': 'y', 'basics.description': 'fine' }, expectedVersion: 1 },
    });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
    expect(Object.keys(r.body.error.fieldErrors).sort()).toEqual(['basics.title', 'basics.usesAI', 'nope.question']);
    expect(r.body.error.fieldErrors['basics.title'][0]).toMatch(/too long.*Shorten it/);
    expect(r.body.error.fieldErrors['basics.usesAI'][0]).toBe('Choose Yes or No.');
    expect((await call('submissions.get', 'sam', { params: { id } })).body.version).toBe(1);
    const envelope = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: 'bad', expectedVersion: 1 } });
    expect(envelope.status).toBe(400);
  });

  it('a question from another view is rejected; a view that does not exist is 400', async () => {
    const id = idOf(await newDraft('sam'));
    const r = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'risk.aiReliance': { value: true } }, expectedVersion: 1 } });
    expect(r.status).toBe(400);
    expect(r.body.error.fieldErrors['risk.aiReliance'][0]).toMatch(/not part of this form/);
    const v = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'nope', answers: {}, expectedVersion: 1 } });
    expect(v.status).toBe(400);
  });

  it('only the owner edits a draft: others 403, 401 without a person; a BA in a draft gets 409 with the reason; the wrong view is 409', async () => {
    const id = idOf(await newDraft('sam'));
    const body = { viewId: 'round1', answers: { 'basics.title': 'Hijack' }, expectedVersion: 1 };
    expect((await call('submissions.saveAnswers', undefined, { params: { id }, body })).status).toBe(401);
    expect((await call('submissions.saveAnswers', 'jamie', { params: { id }, body })).status).toBe(403);
    expect((await call('submissions.saveAnswers', 'dana', { params: { id }, body })).status).toBe(403);
    const ba = await call('submissions.saveAnswers', 'bea', { params: { id }, body });
    expect(ba.status).toBe(409);
    expect(ba.body.error.code).toBe('WRONG_STAGE');
    expect(ba.body.error.blockedBy?.[0] ?? ba.body.error.message).toMatch(/Draft/);
    const wrongView = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { ...body, viewId: 'round2' } });
    expect(wrongView.status).toBe(409);
    expect((await call('submissions.saveAnswers', 'sam', { params: { id: 'NOPE' }, body })).status).toBe(404);
  });

  it('a stale version is 409 with the current version and the server’s current answers for the questions that differ', async () => {
    const id = idOf(await newDraft('sam'));
    await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': 'theirs' }, expectedVersion: 1 } });
    const stale = await call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'round1', answers: { 'basics.description': 'mine', 'basics.beneficiaries': 'unrelated' }, expectedVersion: 1 },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 2, currentAnswers: { 'basics.description': 'theirs', 'basics.beneficiaries': null } });
    expect((await call('submissions.get', 'sam', { params: { id } })).body.view.answers['basics.description'].value).toBe('theirs');
    // Keep mine: the retry on the current version succeeds.
    const retry = await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': 'mine' }, expectedVersion: 2 } });
    expect(retry.status).toBe(200);
  });

  it('concurrent saves on the same version: exactly one succeeds', async () => {
    const id = idOf(await newDraft('sam'));
    const results = await Promise.all(
      ['a', 'b', 'c', 'd'].map((v) =>
        call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': v }, expectedVersion: 1 } }),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    expect((await call('submissions.get', 'sam', { params: { id } })).body.version).toBe(2);
    expect((await rt.deps.submissionReader.history(id, { staff: true })).items).toHaveLength(2);
  });
});

describe('round 1 follow-up questions (D-54)', () => {
  const submit = (id: string, version: number) => call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: version } });

  it('a Yes shows the follow-up and sending waits for it; answering it lets the request go', async () => {
    const id = idOf(await newDraft());
    const s = await fillRound1(id, 'sam', 1, { ...ROUND1_COMPLETE, 'basics.usesAI': true, 'basics.involvesPHI': true });
    const blocked = await submit(id, s.body.version);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(blocked.body.error.blockedBy.join(' ')).toContain('What would the AI do in this idea?');
    expect(blocked.body.error.blockedBy.join(' ')).toContain('What patient information would it use, and who would see it?');
    const blank = await fillRound1(id, 'sam', s.body.version, { 'basics.aiPurpose': '   ', 'basics.phiDetail': 'Appointment dates only.' });
    expect((await submit(id, blank.body.version)).status).toBe(409);
    const done = await fillRound1(id, 'sam', blank.body.version, { 'basics.aiPurpose': 'It would sort messages by topic.' });
    expect((await submit(id, done.body.version)).status).toBe(200);
  });

  it('a hidden follow-up never blocks sending: Yes, typed, then No keeps the text but it is not an answer', async () => {
    const id = idOf(await newDraft());
    const yes = await fillRound1(id, 'sam', 1, { ...ROUND1_COMPLETE, 'basics.usesAI': true, 'basics.aiPurpose': 'Typed while it was Yes.' });
    const no = await fillRound1(id, 'sam', yes.body.version, { 'basics.usesAI': false });
    expect((await rt.deps.submissionReader.load(id))!.answers['basics.aiPurpose']).toBe('Typed while it was Yes.');
    const view = (await call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.answers['basics.aiPurpose']?.value ?? undefined).toBeUndefined();
    expect((await submit(id, no.body.version)).status).toBe(200);
  });
});

describe('transitions', () => {
  it('submit with missing answers: 409 REQUIREMENT_UNMET listing what to answer; nothing changes', async () => {
    const id = idOf(await newDraft('sam'));
    const r = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: 1 } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(r.body.error.blockedBy.join(' ')).toMatch(/Answer "What is a short title/);
    expect((await call('submissions.get', 'sam', { params: { id } })).body.view.stage.id).toBe('draft');
  });

  it('submit assigns INN-<year>-0001, moves to triage, indexes it for the BA, and the reference resolves', async () => {
    const { id, t } = await submitted('sam');
    expect(t.status).toBe(200);
    expect(t.body).toMatchObject({ transitionId: 'submit', fromStage: 'draft', toStage: 'triage', reference: 'INN-2026-0001' });
    expect(t.body.submission.view).toMatchObject({ reference: 'INN-2026-0001', stage: { id: 'triage' } });
    const queue = await rt.deps.submissionReader.listByStage('innovation', 'triage');
    expect(queue.items.map((i) => i.id)).toEqual([id]);
    expect(await rt.deps.attention.count({ oid: PEOPLE['bea']!.oid, roles: ['ba'] })).toBe(1);
    expect(await rt.deps.submissionReader.findIdByReference('INN-2026-0001')).toBe(id);
    const events = await rt.deps.submissionReader.history(id, { staff: true });
    expect(events.items.map((e) => e.action)).toEqual(['created', 'answersSaved', 'submit']);
    const byRef = await call('submissions.byReference', 'sam', { params: { ref: 'inn-2026-0001' } });
    expect(byRef.body).toEqual({
      id,
      reference: 'INN-2026-0001',
      title: 'Automated discharge reminders',
      typeId: 'innovation',
      stage: { id: 'triage', label: 'With a business analyst' },
    });
    // After submit the owner can no longer edit round 1.
    const edit = await call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'round1', answers: { 'basics.title': 'Late' }, expectedVersion: t.body.submission.version },
    });
    expect(edit.status).toBe(409);
  });

  it('concurrent submits of the same draft: exactly one succeeds and one number is used', async () => {
    const d = await newDraft('sam');
    const id = idOf(d);
    const s = await fillRound1(id);
    const results = await Promise.all(
      [1, 2, 3].map(() => call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: s.body.version } })),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    const events = (await rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'submit');
    expect(events).toHaveLength(1);
  });

  it('reference numbers are unique and sequential under concurrent submits by different people', async () => {
    const drafts = await Promise.all(
      ['sam', 'jamie', 'sam', 'jamie', 'sam', 'jamie', 'sam', 'jamie'].map(async (who) => {
        const id = idOf(await newDraft(who));
        const s = await fillRound1(id, who);
        return { id, who, version: s.body.version as number };
      }),
    );
    const results = await Promise.all(
      drafts.map((d) => call('submissions.transition', d.who, { params: { id: d.id }, body: { transitionId: 'submit', expectedVersion: d.version } })),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const refs = results.map((r) => r.body.reference as string).sort();
    expect(refs).toEqual(Array.from({ length: 8 }, (_v, i) => `INN-2026-${String(i + 1).padStart(4, '0')}`));
    for (const ref of refs) expect(await rt.deps.submissionReader.findIdByReference(ref)).not.toBeNull();
  });

  it('403 for a person who may not run the step; 401; 400 unknown step; 409 for a served step in the wrong stage', async () => {
    const d = await newDraft('sam');
    const id = idOf(d);
    const body = { transitionId: 'submit', expectedVersion: 1 };
    expect((await call('submissions.transition', undefined, { params: { id }, body })).status).toBe(401);
    expect((await call('submissions.transition', 'jamie', { params: { id }, body })).status).toBe(403);
    expect((await call('submissions.transition', 'bea', { params: { id }, body })).status).toBe(403);
    expect((await call('submissions.transition', 'dana', { params: { id }, body })).status).toBe(403);
    expect((await call('submissions.transition', 'sam', { params: { id }, body: { ...body, transitionId: 'nope' } })).status).toBe(400);
    expect((await call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'toGovernance', expectedVersion: 1, governanceBodyId: 'dec' } })).status).toBe(409);
    expect((await call('submissions.transition', 'sam', { params: { id: 'NOPE' }, body })).status).toBe(404);
  });

  it('wrong stage is 409 with reasons; a stale version is 409 with the current version', async () => {
    const { id, t } = await submitted('sam');
    const again = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: t.body.submission.version } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('WRONG_STAGE');
    expect(again.body.error.blockedBy[0]).toMatch(/not available while the request is in/);
    const stale = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'withdraw', expectedVersion: 1 } });
    expect(stale.status).toBe(409);
    expect(stale.body.error.currentVersion).toBe(t.body.submission.version);
    const withdrawWrongStage = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'withdraw', expectedVersion: t.body.submission.version } });
    expect(withdrawWrongStage.status).toBe(409);
  });

  it('withdraw is the owner’s and closes a draft', async () => {
    const id = idOf(await newDraft('sam'));
    expect((await call('submissions.transition', 'jamie', { params: { id }, body: { transitionId: 'withdraw', expectedVersion: 1 } })).status).toBe(403);
    const w = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'withdraw', expectedVersion: 1, reason: 'Changed my mind' } });
    expect(w.status).toBe(200);
    expect(w.body.submission.view.stage.id).toBe('withdrawn');
    expect(w.body.submission.view.history.at(-1)).toMatchObject({ action: 'withdraw', reason: 'Changed my mind' });
  });

  it('a BA asks for more information; only the owner answers it; the request returns to triage', async () => {
    const { id, t } = await submitted('sam');
    const ask = await call('submissions.transition', 'bea', {
      params: { id },
      body: { transitionId: 'requestInfo', expectedVersion: t.body.submission.version, reason: 'Which units would pilot this?', askedQuestionIds: ['basics.beneficiaries'] },
    });
    expect(ask.status).toBe(200);
    expect(ask.body.submission.audience).toBe('staff');
    const noReason = await call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', expectedVersion: 1 } });
    expect([409]).toContain(noReason.status);
    const view = (await call('submissions.get', 'sam', { params: { id } })).body;
    expect(view.view.stage.id).toBe('moreInfo');
    expect(view.view.infoRequest).toMatchObject({ message: 'Which units would pilot this?', askedQuestionIds: ['basics.beneficiaries'], askedBy: 'Bea Lin' });
    expect(view.editableViewIds.sort()).toEqual(['infoResponse', 'round1']);
    expect(await rt.deps.attention.count({ oid: PEOPLE['sam']!.oid, roles: ['submitter'] })).toBe(1);

    const early = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: view.version } });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('REQUIREMENT_UNMET');
    expect((await call('submissions.transition', 'jamie', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: view.version } })).status).toBe(403);
    expect(
      (await call('submissions.saveAnswers', 'jamie', { params: { id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'x' }, expectedVersion: view.version } }))
        .status,
    ).toBe(403);

    const saved = await call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'infoResponse', answers: { 'info.response': 'Med-surg 4 East first; about 12 carts.' }, expectedVersion: view.version },
    });
    expect(saved.status).toBe(200);
    const done = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: saved.body.version } });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ fromStage: 'moreInfo', toStage: 'triage' });
  });

  it('a second request for more information starts with its own reply unanswered; the form answers stay', async () => {
    const { id, t } = await submitted('sam');
    const ask = (reason: string, version: number, asked: string[]) =>
      call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', expectedVersion: version, reason, askedQuestionIds: asked } });
    const first = await ask('Which units?', t.body.submission.version, ['basics.beneficiaries']);
    expect(first.status).toBe(200);
    const v1 = (await call('submissions.get', 'sam', { params: { id } })).body;
    const saved = await call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'infoResponse', answers: { 'info.response': 'Med-surg first.' }, expectedVersion: v1.version },
    });
    const done = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: saved.body.version } });
    expect(done.status).toBe(200);
    const v2 = (await call('submissions.get', 'sam', { params: { id } })).body;
    // The same question again, and then a message only: each round starts with the reply unanswered.
    for (const asked of [['basics.beneficiaries'], []]) {
      const again = await ask('One more thing.', v2.version, asked);
      expect(again.status).toBe(200);
      const now = (await call('submissions.get', 'sam', { params: { id } })).body;
      expect(now.view.stage.id).toBe('moreInfo');
      expect(now.view.answers['info.response']).toBeUndefined();
      expect(now.view.answers['basics.beneficiaries']).toBeDefined();
      const back = await call('submissions.saveAnswers', 'sam', {
        params: { id },
        body: { viewId: 'infoResponse', answers: { 'info.response': 'Second reply.' }, expectedVersion: now.version },
      });
      const sent = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: back.body.version } });
      expect(sent.status).toBe(200);
      v2.version = (await call('submissions.get', 'sam', { params: { id } })).body.version;
    }
  });
});

describe('mark decision seen', () => {
  it('owner only; 409 until the request is closed; idempotent; clears the attention item', async () => {
    const id = idOf(await newDraft('sam'));
    expect((await call('submissions.seen', 'sam', { params: { id }, body: {} })).status).toBe(409);
    const w = await call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'withdraw', expectedVersion: 1 } });
    expect(await rt.deps.attention.count({ oid: PEOPLE['sam']!.oid, roles: [] })).toBe(1);
    expect((await call('submissions.seen', 'jamie', { params: { id }, body: {} })).status).toBe(403);
    expect((await call('submissions.seen', 'bea', { params: { id }, body: {} })).status).toBe(403);
    expect((await call('submissions.seen', undefined, { params: { id }, body: {} })).status).toBe(401);
    expect((await call('submissions.seen', 'sam', { params: { id: 'NOPE' }, body: {} })).status).toBe(404);
    const stale = await call('submissions.seen', 'sam', { params: { id }, body: { expectedVersion: 1 } });
    expect(stale.status).toBe(409);
    const seen = await call('submissions.seen', 'sam', { params: { id }, body: { expectedVersion: w.body.submission.version } });
    expect(seen.status).toBe(200);
    expect(seen.body.decisionSeenAt).toBeTruthy();
    expect(await rt.deps.attention.count({ oid: PEOPLE['sam']!.oid, roles: [] })).toBe(0);
    const again = await call('submissions.seen', 'sam', { params: { id }, body: {} });
    expect(again.status).toBe(200);
    expect(again.body.version).toBe(seen.body.version);
    expect((await call('submissions.get', 'sam', { params: { id } })).body.decisionSeen).toBe(true);
  });
});

describe('find by reference', () => {
  it('404 when missing, 400 when malformed, 403 for someone who may not see it, 200 for the owner and staff', async () => {
    const { id } = await submitted('sam');
    expect((await call('submissions.byReference', 'sam', { params: { ref: 'INN-2026-0099' } })).status).toBe(404);
    expect((await call('submissions.byReference', 'sam', { params: { ref: 'not-a-reference' } })).status).toBe(400);
    expect((await call('submissions.byReference', 'jamie', { params: { ref: 'INN-2026-0001' } })).status).toBe(403);
    expect((await call('submissions.byReference', undefined, { params: { ref: 'INN-2026-0001' } })).status).toBe(401);
    for (const who of ['sam', 'bea', 'ada']) expect((await call('submissions.byReference', who, { params: { ref: 'INN-2026-0001' } })).body.id, who).toBe(id);
  });
});

describe('staff answers stay private until committed (D-41)', () => {
  it('a BA autosave is hidden from the submitter; a commit publishes it; an admin correction needs a reason', async () => {
    const { id, t } = await submitted('sam');
    const v0 = t.body.submission.version as number;
    const typing = await call('submissions.saveAnswers', 'bea', {
      params: { id },
      body: { viewId: 'round2', answers: { 'clin.safety': 'draft thoughts' }, commit: false, expectedVersion: v0 },
    });
    expect(typing.status).toBe(200);
    const hidden = await call('submissions.get', 'sam', { params: { id } });
    expect(JSON.stringify(hidden.body)).not.toContain('draft thoughts');
    const staff = await call('submissions.get', 'bea', { params: { id } });
    expect(staff.body.submission.answers['clin.safety']).toBe('draft thoughts');
    expect(staff.body.submission.answerMeta['clin.safety']).toEqual({ pendingPublish: true });
    const done = await call('submissions.saveAnswers', 'bea', {
      params: { id },
      body: { viewId: 'round2', answers: { 'clin.safety': 'final wording' }, commit: true, expectedVersion: typing.body.version },
    });
    expect(done.status).toBe(200);
    expect((await call('submissions.get', 'sam', { params: { id } })).body.view.answers['clin.safety']).toEqual({ value: 'final wording' });
    expect((await call('submissions.get', 'bea', { params: { id } })).body.submission.answerMeta).toBeUndefined();
    // The submitter cannot write staff views.
    expect(
      (await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round2', answers: { 'clin.safety': 'x' }, expectedVersion: done.body.version } })).status,
    ).toBe(409);
    // Admin: round 1 is not editable in triage, so a correction needs a reason.
    const noReason = await call('submissions.saveAnswers', 'ada', {
      params: { id },
      body: { viewId: 'round1', answers: { 'basics.title': 'Fixed typo' }, expectedVersion: done.body.version },
    });
    expect(noReason.status).toBe(409);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');
  });
});
