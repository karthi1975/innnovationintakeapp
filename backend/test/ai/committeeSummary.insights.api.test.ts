// Combined insights for governance, end to end (ARCH-ai-assistance 2.5, IR-A27): the real routes, the seeded IT request published with
// the insights variant, a scripted model. E7 of the front-door seed waits in governance with three signed-off domains whose comments
// differ on sign-in. The structure (version, points, differences, nothingYet) sits at the top level of the draft view and of the confirmed
// view, never on an edited summary, and only staff who could already read the summary get it. No network.
import { describe, expect, it } from 'vitest';
import type { LlmRequest } from '@intake/shared/ports/index';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { apiFor } from '../helpers/api.ts';
import { loadSubmission, toAggregate } from '../../src/usecases/submissions/access.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { FakeLlmClient } from '../fakes/llm/FakeLlmClient.ts';

const PEOPLE = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
const SECURITY_QUOTE = 'only if the page uses the university sign-in';
const APPLICATIONS_QUOTE = 'no changes to sign-in are needed';

const scripted = (request: LlmRequest): unknown => {
  if (request.promptVersion !== 'committeeSummary@2') throw new Error(`unexpected prompt ${request.promptVersion}`);
  return {
    points: [
      { text: 'Security sets a condition on sign-in.', section: 'signoff:security', quote: SECURITY_QUOTE },
      { text: 'Applications sees no change to sign-in.', section: 'signoff:applications', quote: APPLICATIONS_QUOTE },
    ],
    differences: [{ text: 'Security asks for the university sign-in, and Applications says sign-in does not change.', first: { section: 'signoff:security', quote: SECURITY_QUOTE }, second: { section: 'signoff:applications', quote: APPLICATIONS_QUOTE } }],
  };
};

async function world() {
  const fake = new FakeLlmClient(scripted);
  const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE, llm: fake });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrInsights: true });
  const call = apiFor(rt.deps);
  const spec = frontDoorExample('E7');
  const page = await rt.deps.submissionReader.listByUser(PEOPLE[spec.owner]!.oid, { limit: 100 });
  let id = '';
  for (const item of page.items) if ((await rt.deps.submissionReader.load(item.id))!.answers['basics.title'] === spec.title) id = item.id;
  const ask = async (who: string) => {
    const r = await call('ai.requestJob', who, { params: { id }, body: { task: 'committeeSummary' } });
    await rt.queue.idle();
    return r;
  };
  const read = async (who: string) => call('summary.get', who, { params: { id } });
  return { rt, fake, call, id, ask, read };
}

describe('the seeded request in governance can be drafted, and the structure reaches the draft and the confirmed view', () => {
  it('E7 is in governance; the coordinator asks, reads the draft with the structure at the top level, confirms, and reads it again', async () => {
    const w = await world();
    expect((await w.rt.deps.submissionReader.load(w.id))!.stage).toBe('governance');
    expect((await w.ask('bea-lin')).status).toBe(202);
    const drafted = (await w.read('bea-lin')).body;
    expect(drafted.draft).toMatchObject({ status: 'pending', version: 2 });
    expect(drafted.draft.points.map((p: { section: string }) => p.section)).toEqual(['signoff:security', 'signoff:applications']);
    expect(drafted.draft.differences).toHaveLength(1);
    expect(drafted.draft.differences[0].first).toEqual({ section: 'signoff:security', quote: SECURITY_QUOTE });
    expect(drafted.draft.nothingYet).toEqual([]);
    expect(drafted.draft.text).toContain(SECURITY_QUOTE);
    expect(drafted.confirmed).toBeUndefined();

    const done = await w.call('summary.decide', 'bea-lin', { params: { id: w.id }, body: { suggestionId: drafted.draft.suggestionId, decision: 'accept', expectedVersion: drafted.version } });
    expect(done.status).toBe(200);
    const confirmed = done.body.confirmed;
    expect(confirmed).toMatchObject({ version: 2, edited: false, text: drafted.draft.text });
    expect(confirmed.points).toEqual(drafted.draft.points);
    expect(confirmed.differences).toEqual(drafted.draft.differences);
    expect(confirmed.nothingYet).toEqual([]);
    expect(done.body.draft).toBeUndefined();
  });

  it('an edited summary is confirmed without the structure, because it no longer matches the confirmed text', async () => {
    const w = await world();
    await w.ask('bea-lin');
    const drafted = (await w.read('bea-lin')).body;
    const done = await w.call('summary.decide', 'bea-lin', { params: { id: w.id }, body: { suggestionId: drafted.draft.suggestionId, decision: 'edit', editedText: 'Security wants the university sign-in; Applications sees no change.', expectedVersion: drafted.version } });
    expect(done.status).toBe(200);
    expect(done.body.confirmed).toMatchObject({ edited: true, text: 'Security wants the university sign-in; Applications sees no change.' });
    for (const key of ['version', 'points', 'differences', 'nothingYet']) expect(done.body.confirmed, key).not.toHaveProperty(key);
    expect((await w.read('bea-lin')).body.confirmed).not.toHaveProperty('points');
  });

  it('a rejected draft leaves nothing to read', async () => {
    const w = await world();
    await w.ask('bea-lin');
    const drafted = (await w.read('bea-lin')).body;
    const done = await w.call('summary.decide', 'bea-lin', { params: { id: w.id }, body: { suggestionId: drafted.draft.suggestionId, decision: 'reject', expectedVersion: drafted.version } });
    expect(done.body.draft).toBeUndefined();
    expect(done.body.confirmed).toBeUndefined();
  });
});

describe('after the decision is recorded the server refuses a new draft', () => {
  it('409 WRONG_STAGE with the wrong-stage words, for the coordinator and the admin, and nothing is queued', async () => {
    const w = await world();
    const { ws } = await loadSubmission(w.rt.deps, w.id);
    await w.rt.deps.submissionWriter.commit(toAggregate({ ...ws, stage: 'decided' }), ws.version, [], [], []);
    for (const who of ['bea-lin', 'ada-park']) {
      const r = await w.ask(who);
      expect(r.status, who).toBe(409);
      expect(r.body.error.code, who).toBe('WRONG_STAGE');
      expect(r.body.error.message, who).toBe('AI help is not available at this stage of the request.');
    }
  });
});

describe('authorization is unchanged: the structure reaches nobody who could not already read the summary', () => {
  it('401 for no one, 403 for the requester and a domain reviewer, on the read, the ask and the decision; the admin reads it', async () => {
    const w = await world();
    await w.ask('bea-lin');
    const draft = (await w.read('bea-lin')).body.draft;
    expect((await w.read(undefined as never)).status).toBe(401);
    for (const who of ['jamie-doe', 'sam-ortiz', 'reviewer-security']) {
      const r = await w.read(who);
      expect(r.status, who).toBe(403);
      expect(JSON.stringify(r.body), who).not.toContain(SECURITY_QUOTE);
      expect((await w.ask(who)).status, who).toBe(403);
      expect((await w.call('summary.decide', who, { params: { id: w.id }, body: { suggestionId: draft.suggestionId, decision: 'accept', expectedVersion: 1 } })).status, who).toBe(403);
    }
    expect((await w.read('ada-park')).body.draft).toMatchObject({ version: 2 });
  });

  it('the requester\'s own view of the request carries nothing of a combined-insights summary, draft or confirmed', async () => {
    const w = await world();
    await w.ask('bea-lin');
    const drafted = (await w.read('bea-lin')).body;
    const mine = async () => (await w.call('submissions.get', 'jamie-doe', { params: { id: w.id } })).body;
    const before = JSON.stringify(await mine());
    expect(before).not.toContain(drafted.draft.text.slice(0, 40));
    expect(JSON.parse(before).view.committeeSummary).toBeUndefined();
    await w.call('summary.decide', 'bea-lin', { params: { id: w.id }, body: { suggestionId: drafted.draft.suggestionId, decision: 'accept', expectedVersion: drafted.version } });
    const view = (await mine()).view;
    expect(view).not.toHaveProperty('committeeSummary');
    expect(view).not.toHaveProperty('committeeSummaryOutdated');
    // The sign-off comment is the owner's to read where it is (the domain row); the summary built from it is not.
    expect(JSON.stringify(view)).not.toContain(drafted.draft.text);
    expect(JSON.stringify(view)).not.toContain('Applications sees no change to sign-in.');
    for (const key of ['points', 'differences', 'nothingYet']) expect(JSON.stringify(view), key).not.toContain(`"${key}"`);
  });
});

describe('a combined-insights summary is staff-only in every form (a sentinel planted in a private answer; the sign-off comment itself shows on the domain row, so only the summary built from it is checked)', () => {
  const DOOR_SENTINEL = 'ZQX-DOOR-7781-private-budget';
  const NOTE_SENTINEL = 'ZQX-NOTE-4402-private-condition';

  const sentinelWorld = async () => {
    const script = (request: LlmRequest): unknown => {
      if (request.promptVersion !== 'committeeSummary@2') throw new Error(`unexpected prompt ${request.promptVersion}`);
      return {
        points: [
          { text: 'Applications gave a budget.', section: 'door:applications', quote: DOOR_SENTINEL },
          { text: 'Security set a condition.', section: 'signoff:security', quote: NOTE_SENTINEL },
        ],
        differences: [{ text: 'Applications and Security differ.', first: { section: 'door:applications', quote: DOOR_SENTINEL }, second: { section: 'signoff:security', quote: NOTE_SENTINEL } }],
      };
    };
    const rt = await buildTestDeps({ bootstrap: false, people: PEOPLE, llm: new FakeLlmClient(script) });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrInsights: true });
    const call = apiFor(rt.deps);
    const spec = frontDoorExample('E7');
    const page = await rt.deps.submissionReader.listByUser(PEOPLE[spec.owner]!.oid, { limit: 100 });
    let id = '';
    for (const item of page.items) if ((await rt.deps.submissionReader.load(item.id))!.answers['basics.title'] === spec.title) id = item.id;
    // Plant the sentinels: a committed (staff-only) door answer and a sign-off comment.
    const agg = (await rt.deps.submissionReader.load(id))!;
    const ws = (await loadSubmission(rt.deps, id)).ws;
    const door = await rt.deps.doors!.load(id);
    const state = door.answers;
    await rt.deps.doors!.putAnswers(agg, { state: { ...state, visibleAnswers: { ...state.visibleAnswers, 'fin.savings': { ...state.visibleAnswers['fin.savings']!, value: `Costs ${DOOR_SENTINEL} a year` } } }, expectedVersion: state.version }, []);
    const planted = {
      ...ws,
      domainReviews: ws.domainReviews.map((d) => (d.domain === 'security' ? { ...d, comment: `Fine if ${NOTE_SENTINEL}.` } : d)),
    };
    await rt.deps.submissionWriter.commit(toAggregate(planted), ws.version, [], [], []);
    const confirm = async (decision: 'accept' | 'edit') => {
      await call('ai.requestJob', 'bea-lin', { params: { id }, body: { task: 'committeeSummary' } });
      await rt.queue.idle();
      const drafted = (await call('summary.get', 'bea-lin', { params: { id } })).body;
      const done = await call('summary.decide', 'bea-lin', { params: { id }, body: { suggestionId: drafted.draft.suggestionId, decision, ...(decision === 'edit' ? { editedText: `Edited: applications says ${DOOR_SENTINEL}.` } : {}), expectedVersion: drafted.version } });
      expect(done.status).toBe(200);
      return { drafted, done };
    };
    /** Every response the owner can get about this request. */
    const ownerResponses = async (): Promise<string[]> => {
      const ref = (await rt.deps.submissionReader.load(id))!.reference!;
      const calls: [string, Record<string, string>, Record<string, string>?][] = [
        ['submissions.get', { id }],
        ['submissions.byReference', { ref }],
        ['submissions.history', { id }],
        ['submissions.listMine', {}],
        ['ai.listSuggestions', { id }],
        ['doors.get', { id }],
      ];
      const out: string[] = [];
      for (const [route, params] of calls) {
        const r = await call(route, 'jamie-doe', { params });
        expect([200, 403], route).toContain(r.status);
        out.push(JSON.stringify(r.body));
      }
      return out;
    };
    return { call, id, confirm, ownerResponses, rt };
  };

  it('confirmed as drafted: the owner gets no text, points or quotes anywhere, and staff still get the structure', async () => {
    const w = await sentinelWorld();
    const { drafted, done } = await w.confirm('accept');
    expect(drafted.draft.text).toContain(DOOR_SENTINEL);
    expect(done.body.confirmed.points).toHaveLength(2);
    expect(done.body.confirmed.differences).toHaveLength(1);
    expect(JSON.stringify(done.body.confirmed)).toContain(NOTE_SENTINEL);
    const view = (await w.call('submissions.get', 'jamie-doe', { params: { id: w.id } })).body.view;
    expect(view).not.toHaveProperty('committeeSummary');
    for (const body of await w.ownerResponses()) {
      expect(body).not.toContain(DOOR_SENTINEL);
      expect(body).not.toContain('Where the domains differ');
      expect(body).not.toContain('Security set a condition.');
    }
    expect((await w.call('summary.get', 'ada-park', { params: { id: w.id } })).body.confirmed.points).toHaveLength(2);
    // The coordinator's own view of the request still has the confirmed text.
    expect(JSON.stringify((await w.call('submissions.get', 'bea-lin', { params: { id: w.id } })).body)).toContain(DOOR_SENTINEL);
  });

  it('confirmed after an edit: still nothing for the owner', async () => {
    const w = await sentinelWorld();
    await w.confirm('edit');
    const view = (await w.call('submissions.get', 'jamie-doe', { params: { id: w.id } })).body.view;
    expect(view).not.toHaveProperty('committeeSummary');
    for (const body of await w.ownerResponses()) {
      expect(body).not.toContain(DOOR_SENTINEL);
      expect(body).not.toContain('Edited: applications says');
    }
  });

  it('after the decision is recorded the owner still gets nothing of it; another requester still gets 403', async () => {
    const w = await sentinelWorld();
    await w.confirm('accept');
    for (const route of ['submissions.get', 'submissions.history', 'similar.list']) {
      expect((await w.call(route, 'sam-ortiz', { params: { id: w.id } })).status, route).toBe(403);
    }
    for (const who of ['sam-ortiz', 'reviewer-security']) expect((await w.call('summary.get', who, { params: { id: w.id } })).status, who).toBe(403);
    for (const body of await w.ownerResponses()) expect(body).not.toContain(DOOR_SENTINEL);
  });
});
