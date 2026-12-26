// The routing trial (ARCH-all-screens ADR-S9) over the real routes: the draft's rules against the published ones, on the same stored answers.
// Made-up requests of the IT request type. The first block also runs on DynamoDB Local when DYNAMODB_LOCAL_ENDPOINT is set.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Condition } from '@intake/shared/definitions/types';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { answerIn, T, world, type World } from './routingTrialWorld.ts';
import { buildMinimalType, ok } from './world.ts';

function basics(make: () => Promise<World>): void {
  let x: World;
  beforeAll(async () => {
    x = await make();
  });

  it('a draft with no change gives no difference; widening one rule gives exactly the requests it should', async () => {
    const [none, , ai, design] = [
      await x.plant(),
      await x.plant({}, { stage: 'decided' }),
      await x.plant({ 'route.usesAI': 'yes' }),
      await x.plant({ 'route.newDesign': 'yes', 'route.usesAI': 'unsure' }),
    ];
    await x.open();
    const same = await x.trial();
    expect(same).toMatchObject({ revision: await x.revision(), tried: 4, undecided: 0, changed: [] });
    expect(same).not.toHaveProperty('truncated');
    expect(x.count(same, 'ai')).toEqual({ domain: 'ai', before: 2, after: 2 });

    // Security is also asked when the solution uses AI.
    await x.rule('security', { any: [answerIn('route.existingService', 'no', 'unsure'), answerIn('route.usesAI', 'yes', 'unsure')] });
    const wider = await x.trial();
    expect(wider.revision).toBe(await x.revision());
    expect(wider.changed.map((c) => [c.id, c.added, c.removed])).toEqual([
      [design, ['security'], []],
      [ai, ['security', 'projectManagement'], []],
    ]);
    expect(x.count(wider, 'security')).toEqual({ domain: 'security', before: 0, after: 2 });
    expect(wider.changed.map((c) => c.id)).not.toContain(none);
    expect(wider.changed[1]!.because).toContainEqual({ domain: 'security', questionId: 'route.usesAI', answer: 'Yes' });
  });
}

describe('the routing trial', () => {
  basics(() => world());
});

describe.skipIf(!DYNAMO_ENDPOINT)('the routing trial on DynamoDB Local', () => {
  guardToDynamoLocal();
  let dispose: (() => Promise<void>) | undefined;
  afterAll(async () => dispose?.());
  basics(async () => {
    const fresh = await freshDynamoTable();
    dispose = fresh.dispose;
    return world(fresh.table);
  });
});

describe('what the trial says', () => {
  let x: World;
  beforeEach(async () => {
    x = await world();
  });

  it('Project Management joins and leaves by the count of the other domains, with no answer as the reason', async () => {
    const id = await x.plant({ 'route.newDesign': 'yes' });
    const two = await x.plant({ 'route.newDesign': 'yes', 'route.usesAI': 'yes' });
    await x.open();
    await x.rule('data', answerIn('route.newDesign', 'yes'));
    const more = await x.trial();
    expect(more.changed.find((c) => c.id === id)).toMatchObject({
      added: ['data', 'projectManagement'],
      because: [{ domain: 'data', questionId: 'route.newDesign', answer: 'Yes' }],
    });
    // Two domains before and three after: Project Management was there already.
    expect(more.changed.find((c) => c.id === two)!.added).toEqual(['data']);

    await x.rule('data', answerIn('route.nonPublicData', 'yes', 'unsure'));
    await x.rule('ai', answerIn('route.usesAI', 'unsure'));
    expect((await x.trial()).changed.map((c) => [c.id, c.removed])).toEqual([[two, ['ai', 'projectManagement']]]);
  });

  it('for a domain that is left out, the answers that brought it in by the published rules', async () => {
    await x.plant({ 'route.application': 'yes', 'route.applicationKinds': { selected: ['newApp', 'other'], other: 'HIDE-OTHER' } });
    await x.open();
    await x.rule('applications', { all: [answerIn('route.application', 'yes'), answerIn('route.usesAI', 'yes')] });
    const [one] = (await x.trial()).changed;
    expect(one!.removed).toEqual(['applications']);
    expect(one!.because).toEqual([
      { domain: 'applications', questionId: 'route.application', answer: 'Yes' },
      { domain: 'applications', questionId: 'route.applicationKinds', answer: 'New application, Other' },
    ]);
  });

  it('a rule that needs a missing answer is counted apart, never as a change, whichever side cannot decide', async () => {
    const old = await x.plant({ 'route.usesAI': 'yes' });
    const open = await x.plant({ 'route.usesAI': undefined });
    await x.open();
    await x.edit({ op: 'add', collection: 'question', item: { id: 'q.new', sectionId: 'routeNew', label: 'A new question', type: 'yesNo', groups: [1] } });
    // The published rule decides, the draft's cannot.
    await x.rule('ai', { isTrue: { answer: 'q.new' } });
    let r = await x.trial();
    expect(r).toMatchObject({ tried: 2, undecided: 2, changed: [] });
    expect(x.count(r, 'ai')).toEqual({ domain: 'ai', before: 0, after: 0 });
    // The published rule cannot decide, the draft's can.
    await x.rule('ai', answerIn('route.existingService', 'yes'));
    r = await x.trial();
    expect(r).toMatchObject({ tried: 2, undecided: 1, changed: [] });
    // One domain undecided and another one changed: it is a changed request, and only the decided domain is named.
    await x.rule('ai', { isTrue: { answer: 'q.new' } });
    await x.rule('data', answerIn('route.usesAI', 'yes'));
    r = await x.trial();
    expect(r.changed.map((c) => [c.id, c.added, c.removed])).toEqual([[old, ['data'], []]]);
    expect(r.undecided).toBe(1);
    expect(r.changed.map((c) => c.id)).not.toContain(open);
  });

  it('neither side can decide and nothing about it is different: the request stays as it is', async () => {
    await x.plant({ 'route.usesAI': undefined, 'route.newDesign': 'yes' });
    await x.open();
    expect(await x.trial()).toMatchObject({ tried: 1, undecided: 0, changed: [] });
    await x.rule('data', answerIn('route.safety', 'yes'));
    expect(await x.trial()).toMatchObject({ tried: 1, undecided: 0, changed: [] });
  });

  it('a count that no side can finish is undecided when one of the counted domains moved', async () => {
    await x.plant({ 'route.newDesign': undefined, 'route.usesAI': undefined });
    await x.open();
    expect(await x.trial({ domain: 'projectManagement' })).toMatchObject({ tried: 1, undecided: 0 });
    await x.rule('data', answerIn('route.safety', 'no'));
    expect(await x.trial({ domain: 'projectManagement' })).toMatchObject({ tried: 1, undecided: 1, changed: [] });
    expect((await x.trial()).changed.map((c) => c.added)).toEqual([['data']]);
  });

  it('"before" is the rules published now, on the same answers: not the version of the request, and not the routing stored on it', async () => {
    const id = await x.plant(
      { 'route.usesAI': 'yes' },
      { extra: { routing: { computedAt: '2026-01-01T00:00:00.000Z', results: [{ domain: 'legal', final: true }] }, overrides: { legal: { routed: true, reason: 'x' } } } },
    );
    await x.open();
    await x.rule('ai', answerIn('route.usesAI', 'unsure'));
    expect((await x.trial()).changed.map((c) => [c.id, c.removed])).toEqual([[id, ['ai']]]);
    // The type's own examples expect the old rule.
    await x.force((d) => void (d.routing.examples = []));
    ok(await x.w.call('admin.draft.publish', 'ada', { params: T, body: { baseRevision: await x.revision(), acknowledgeWarnings: true } }));
    const r = await x.trial();
    expect(r).toMatchObject({ tried: 1, changed: [] });
    expect(x.count(r, 'ai')).toEqual({ domain: 'ai', before: 0, after: 0 });
    expect(x.count(r, 'legal')).toEqual({ domain: 'legal', before: 0, after: 0 });
  });

  it('a rule that is new in the draft adds, and one that is gone removes', async () => {
    await x.plant({ 'route.usesAI': 'yes' });
    await x.open();
    await x.force((d) => void (d.routing.rules = d.routing.rules.filter((r) => r.domain !== 'ai')));
    const r = await x.trial();
    expect(r.changed[0]).toMatchObject({ removed: ['ai'], because: [{ domain: 'ai', questionId: 'route.usesAI', answer: 'Yes' }] });
    expect(x.count(r, 'ai')).toEqual({ domain: 'ai', before: 1, after: 0 });
  });

  it('with a domain everything is about that one, and an unknown one is refused', async () => {
    await x.plant({ 'route.newDesign': 'yes' });
    await x.open();
    await x.rule('data', answerIn('route.newDesign', 'yes'));
    const pm = await x.trial({ domain: 'projectManagement' });
    expect(pm).toMatchObject({
      tried: 1,
      undecided: 0,
      perDomain: [{ domain: 'projectManagement', before: 0, after: 1 }],
      changed: [{ added: ['projectManagement'], removed: [], because: [] }],
    });
    expect((await x.trial({ domain: 'legal' })).changed).toEqual([]);
    const bad = await x.call({ domain: 'nope' });
    expect([bad.status, Object.keys(bad.body.error.fieldErrors)]).toEqual([400, ['domain']]);
  });

  it('drafts never count, sent or closed ones do, and one withdrawn before it was sent is still a draft', async () => {
    await x.plant({}, { stage: 'draft', reference: undefined } as unknown as Partial<SubmissionAggregate>);
    await x.plant({}, { stage: 'withdrawn', reference: undefined } as unknown as Partial<SubmissionAggregate>);
    for (const stage of ['withdrawn', 'disqualified', 'decided', 'moreInfo', 'domainReview', 'governance']) await x.plant({}, { stage });
    await x.plant({}, { typeId: 'innovation' });
    await x.open();
    expect((await x.trial()).tried).toBe(6);
  });

  it('sends no typed text, whatever the rules read; only the title', async () => {
    const published = (await x.w.rt.deps.definitions.getPublished('itRequest'))!;
    const typed = Object.fromEntries(published.questions.filter((q) => q.type === 'longText' || q.type === 'shortText').map((q) => [q.id, `HIDE-${q.id}`]));
    expect(Object.keys(typed).length).toBeGreaterThan(5);
    await x.plant(
      { ...typed, 'route.usesAI': 'yes', 'route.application': 'yes', 'route.applicationKinds': { selected: ['other', 'HIDE-OPTION'], other: 'HIDE-OTHER' } },
      { title: 'The title' },
    );
    await x.open();
    // A rule never reads a text question (422). A text stored under a question that is a choice now is not one of its options.
    await x.force((d) => {
      const rule = (domain: string, when: Condition) =>
        Object.assign(
          d.routing.rules.find((r) => r.domain === domain)!,
          { when },
        );
      rule('data', answerIn('route.usesAI', 'yes'));
      rule('legal', { answered: { answer: 'basics.aiPurpose' } });
      rule('security', { includes: [{ answer: 'route.applicationKinds' }, 'other'] });
      const now = d.questions.find((q) => q.id === 'basics.aiPurpose')!;
      Object.assign(now, { type: 'singleChoice', options: [{ id: 'a', label: 'A' }] });
    });
    const r = await x.trial();
    expect(r.changed[0]!.added).toEqual(expect.arrayContaining(['data', 'legal', 'security']));
    expect(JSON.stringify(r)).not.toContain('HIDE-');
    expect(r.changed[0]!.because.filter((b) => ['data', 'legal', 'security'].includes(b.domain))).toEqual([
      { domain: 'security', questionId: 'route.applicationKinds', answer: 'Other' },
      { domain: 'data', questionId: 'route.usesAI', answer: 'Yes' },
    ]);
    expect(r.changed[0]!.title).toBe('The title');
  });
});

describe('limits and refusals', () => {
  it('the newest 500 of all stages together, read 20 at a time, and it says that there are more', async () => {
    const x = await world();
    for (let i = 0; i < 500; i += 1) await x.plant({}, { stage: i % 2 ? 'triage' : 'decided' });
    await x.open();
    await x.rule('ai', answerIn('route.usesAI', 'no'));
    let r = await x.trial();
    expect([r.tried, r.changed.length, 'truncated' in r]).toEqual([500, 500, false]);
    const last = await x.plant({}, { stage: 'governance' });
    let [now, most, rows] = [0, 0, 0];
    const reader = x.w.rt.deps.submissionReader;
    const { load, listByStage } = reader;
    reader.load = async (id) => {
      most = Math.max(most, (now += 1));
      const agg = await load.call(reader, id);
      now -= 1;
      return agg;
    };
    reader.listByStage = async (...a) => {
      const page = await listByStage.apply(reader, a);
      rows += page.items.length;
      return page;
    };
    r = await x.trial();
    expect([r.tried, r.changed.length, r.truncated]).toEqual([500, 500, true]);
    expect(r.changed.slice(0, 3).map((c) => c.title)).toEqual(['Request 501', 'Request 500', 'Request 499']);
    expect(r.changed[0]!.id).toBe(last);
    expect(r.changed.map((c) => c.title)).not.toContain('Request 1');
    expect(most).toBeLessThanOrEqual(20);
    expect(rows).toBe(501);

    // More than the limit in one stage: its newest are read, and one row more than the limit.
    for (let i = 0; i < 260; i += 1) await x.plant();
    rows = 0;
    r = await x.trial();
    expect([r.tried, r.truncated, r.changed[0]!.title]).toEqual([500, true, 'Request 761']);
    expect(rows).toBe(501 + 250 + 1);
  }, 30_000);

  it('writes nothing', async () => {
    const table = new MemoryItemTable();
    const x = await world(table);
    await x.plant({ 'route.usesAI': 'yes' });
    await x.open();
    await x.rule('ai', answerIn('route.usesAI', 'no'));
    const all = () => JSON.stringify([...(table as unknown as { items: Map<string, unknown> }).items]);
    const before = all();
    expect((await x.trial()).changed).toHaveLength(1);
    await x.trial({ domain: 'ai' });
    expect(all()).toBe(before);
  });

  it('403 for everyone but an admin, before anything about the type is said; 404 for no type and for no draft', async () => {
    const x = await world();
    for (const typeId of ['itRequest', 'nope']) {
      for (const who of ['sam', 'bea', 'dana']) expect((await x.call({}, who, { typeId })).status, `${who} ${typeId}`).toBe(403);
      expect((await x.w.call('admin.draft.routingTrial', undefined, { params: { typeId } })).status).toBe(401);
      expect((await x.call({}, 'ada', { typeId })).status).toBe(404);
    }
  });

  it('422 for a rule that cannot be evaluated, naming its domain', async () => {
    const x = await world();
    await x.open();
    await x.force((d) =>
      Object.assign(
        d.routing.rules.find((r) => r.domain === 'ai')!,
        { when: { isTrue: { answer: 'gone' } } },
      ),
    );
    const r = await x.call();
    expect([r.status, r.body.error.code, Object.keys(r.body.error.fieldErrors)]).toEqual([422, 'UNPROCESSABLE', ['routingRule:ai']]);
    expect(r.body.error.blockedBy).toHaveLength(1);
  });

  it('a type that was never published has nothing to compare with', async () => {
    const x = await world();
    await buildMinimalType(x.w, 'facilities', 'fac');
    const r = ok(await x.call({}, 'ada', { typeId: 'facilities' }));
    expect(r.body).toEqual({ revision: await x.revision('facilities'), tried: 0, undecided: 0, perDomain: [], changed: [] });
  });
});
