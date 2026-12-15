import { beforeEach, describe, expect, it } from 'vitest';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { ROUND1_COMPLETE } from '../helpers/api.ts';
import { buildMinimalType, makeAdminWorld, ok, type AdminWorld } from './world.ts';

let w: AdminWorld;
beforeEach(async () => {
  w = await makeAdminWorld();
});

const edit = (typeId: string, who: string, baseRevision: number, e: DefinitionEdit) => w.call('admin.draft.edit', who, { params: { typeId }, body: { baseRevision, edit: e } });
const draft = async (typeId: string) => (await w.call('admin.draft.get', 'ada', { params: { typeId } })).body.draft;

describe('opening a draft', () => {
  it('there is none until it is opened; opening copies the latest published version and is idempotent', async () => {
    expect((await w.call('admin.draft.get', 'ada', { params: { typeId: 'innovation' } })).body).toEqual({ typeId: 'innovation', draft: null });
    const opened = ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
    expect(opened.body).toMatchObject({ created: true, draft: { basedOnVersion: 1, dirty: false, revision: 1, entityRevs: {} } });
    const published = (await w.rt.deps.definitions.getPublished('innovation'))!;
    expect(opened.body.draft.definition).toEqual(published);
    const again = ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }));
    expect(again.body).toMatchObject({ created: false, draft: { revision: 1 } });
    expect((await w.call('admin.draft.open', 'ada', { params: { typeId: 'nope' } })).status).toBe(404);
  });

  it('a type that was never published opens an empty draft', async () => {
    ok(await w.call('admin.types.create', 'ada', { body: { id: 'facilities', label: 'Facilities', description: 'Requests to Facilities.', referencePrefix: 'FAC' } }), 201);
    const opened = ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'facilities' } }), 201);
    expect(opened.body.draft).toMatchObject({ basedOnVersion: null });
    expect(opened.body.draft.definition.questions).toEqual([]);
  });
});

describe('typed edits', () => {
  it('the first edit opens the draft; it marks the draft dirty and names who changed what', async () => {
    const r = ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: a short name helps staff find it.' } }));
    expect(r.body.entity).toBe('question:basics.title');
    expect(r.body.draft).toMatchObject({ dirty: true, basedOnVersion: 1 });
    expect(r.body.draft.entityRevs['question:basics.title']).toMatchObject({ by: 'Ada Park', rev: r.body.draft.revision });
    expect(r.body.draft.definition.questions.find((q: { id: string }) => q.id === 'basics.title').help).toContain('short name');
    const list = (await w.call('admin.types.list', 'ada')).body.items[0];
    expect(list.hasUnpublishedChanges).toBe(true);
    // the published version is untouched
    const published = (await w.rt.deps.definitions.getPublished('innovation', 1))!;
    expect(published.questions.find((q) => q.id === 'basics.title')!.help).not.toContain('short name');
  });

  it('a dirty draft appears in the admin attention list, and leaves it when published or discarded', async () => {
    const adaPrincipal = { oid: 'oid-ada', roles: ['admin'] };
    const attn = async (): Promise<{ kind: string; typeId?: string }[]> => w.rt.deps.attention.list(adaPrincipal);
    expect(await attn()).toEqual([]);
    ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: x.' } }));
    const items = await attn();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ target: 'ROLE#admin' });
    ok(await w.call('admin.draft.discard', 'ada', { params: { typeId: 'innovation' } }));
    expect(await attn()).toEqual([]);
  });

  it('edits to different entities both succeed from the same revision; the same entity from a stale revision is 409 and names who', async () => {
    const a = ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: A.' } }));
    const base = a.body.draft.revision;
    const b = ok(await edit('innovation', 'ada2', base - 1, { op: 'update', collection: 'question', id: 'strat.problem', set: { help: 'Why we ask: B.' } }));
    expect(b.body.draft.revision).toBe(base + 1);
    const stale = await edit('innovation', 'ada2', base - 1, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: C.' } });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'CONFLICT', entity: 'question:basics.title', currentVersion: base + 1 });
    expect(stale.body.error.message).toContain('Ada Park');
    // with the current revision it goes through
    ok(await edit('innovation', 'ada2', base + 1, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: C.' } }));
    expect((await draft('innovation')).definition.questions.find((q: { id: string }) => q.id === 'basics.title').help).toBe('Why we ask: C.');
  });

  it('two concurrent edits of the same entity: exactly one succeeds; of different entities: both', async () => {
    ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
    const rev = (await draft('innovation')).revision;
    const same = await Promise.all([
      edit('innovation', 'ada', rev, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: one.' } }),
      edit('innovation', 'ada2', rev, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: two.' } }),
    ]);
    expect(same.map((r) => r.status).sort()).toEqual([200, 409]);
    const rev2 = (await draft('innovation')).revision;
    const different = await Promise.all([
      edit('innovation', 'ada', rev2, { op: 'update', collection: 'question', id: 'strat.problem', set: { help: 'Why we ask: three.' } }),
      edit('innovation', 'ada2', rev2, { op: 'update', collection: 'question', id: 'strat.priorities', set: { help: 'Why we ask: four.' } }),
    ]);
    expect(different.map((r) => r.status)).toEqual([200, 200]);
    const d = await draft('innovation');
    expect(d.definition.questions.find((q: { id: string }) => q.id === 'strat.problem').help).toBe('Why we ask: three.');
    expect(d.definition.questions.find((q: { id: string }) => q.id === 'strat.priorities').help).toBe('Why we ask: four.');
  });

  it('refuses a malformed edit (400), an unknown entity (404) and a duplicate id (400), each naming the entity', async () => {
    const bad = await edit('innovation', 'ada', 0, { op: 'add', collection: 'question', item: { id: 'q.x', sectionId: 'strat', label: 'x', type: 'nonsense', groups: [] } as never });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fieldErrors['question:q.x'].length).toBeGreaterThan(0);
    expect((await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'nope', set: { help: 'x' } })).status).toBe(404);
    const dup = await edit('innovation', 'ada', 0, { op: 'add', collection: 'section', item: { id: 'strat', title: 'Again', order: 9 } });
    expect(dup.status).toBe(400);
    expect(dup.body.error.message).toContain('already a section');
    expect((await w.call('admin.draft.edit', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: 0, edit: { op: 'explode' } } })).status).toBe(400);
    expect((await w.call('admin.draft.edit', 'ada', { params: { typeId: 'innovation' }, body: { edit: { op: 'remove', collection: 'question', id: 'x' } } })).status).toBe(400);
  });

  it('the server never accepts a condition it cannot evaluate, and accepts one it can', async () => {
    const q = 'sec.auditability';
    const unknownQ = await edit('innovation', 'ada', 0, { op: 'setVisibleWhen', questionId: q, condition: { isTrue: { answer: 'no.such' } } });
    expect(unknownQ.status).toBe(400);
    expect(unknownQ.body.error.fieldErrors[`question:${q}`][0]).toContain('no.such');
    const op = await edit('innovation', 'ada', 0, { op: 'setVisibleWhen', questionId: q, condition: { bogus: [1] } as never });
    expect(op.status).toBe(400);
    const typeMismatch = await edit('innovation', 'ada', 0, { op: 'setVisibleWhen', questionId: q, condition: { gt: [{ answer: 'basics.title' }, 3] } });
    expect(typeMismatch.status).toBe(400);
    const later = await edit('innovation', 'ada', 0, { op: 'setVisibleWhen', questionId: 'basics.title', condition: { isTrue: { answer: 'basics.usesAI' } } });
    expect(later.status).toBe(400);
    expect(later.body.error.fieldErrors['question:basics.title'][0]).toContain('earlier');
    const good = ok(await edit('innovation', 'ada', 0, { op: 'setVisibleWhen', questionId: q, condition: { label: 'Patient information is involved', isTrue: { answer: 'basics.involvesPHI' } } }));
    expect(good.body.draft.definition.questions.find((x: { id: string }) => x.id === q).visibleWhen).toMatchObject({ isTrue: { answer: 'basics.involvesPHI' } });
    // nothing refused was stored
    expect((await draft('innovation')).definition.questions.find((x: { id: string }) => x.id === 'basics.title').visibleWhen).toBeUndefined();
  });

  it('supports every kind of edit on the Innovation definition', async () => {
    let rev = 0;
    const go = async (e: DefinitionEdit) => {
      const r = ok(await edit('innovation', 'ada', rev, e));
      rev = r.body.draft.revision;
      return r.body.draft.definition;
    };
    await go({ op: 'add', collection: 'section', item: { id: 'extra', title: 'Extra', order: 99 } });
    await go({ op: 'add', collection: 'question', item: { id: 'extra.note', sectionId: 'extra', label: 'Anything else we should know?', type: 'longText', groups: [3] } });
    const added = await go({ op: 'viewAddQuestion', viewId: 'round2', questionId: 'extra.note' });
    expect(added.views.find((v: { id: string }) => v.id === 'round2').questionIds.at(-1)).toBe('extra.note');
    const moved = await go({ op: 'move', collection: 'question', id: 'extra.note', toIndex: 0 });
    expect(moved.questions[0].id).toBe('extra.note');
    await go({ op: 'setRequired', questionId: 'extra.note', required: { isTrue: { answer: 'basics.usesAI' } } });
    const sections = await go({ op: 'move', collection: 'section', id: 'extra', toIndex: 0 });
    expect(sections.sections[0]).toMatchObject({ id: 'extra', order: 1 });
    await go({ op: 'update', collection: 'routingRule', id: 'security', set: { reason: 'Security reviews this.' } as never });
    await go({ op: 'update', collection: 'stage', id: 'triage', set: { whatHappensNext: 'The analyst reads it.' } });
    await go({ op: 'update', collection: 'transition', id: 'submit', set: { confirm: 'Submit now?' } });
    await go({ op: 'update', collection: 'rubric', id: sections.rubrics[0].id, set: { status: 'sample' } });
    await go({ op: 'viewRemoveQuestion', viewId: 'round2', questionId: 'extra.note' });
    await go({ op: 'remove', collection: 'question', id: 'extra.note' });
    const def = await go({ op: 'remove', collection: 'section', id: 'extra' });
    expect(def.questions.some((q: { id: string }) => q.id === 'extra.note')).toBe(false);
    const lint = ok(await w.call('admin.draft.lint', 'ada', { params: { typeId: 'innovation' } }));
    expect(lint.body.errors).toEqual([]);
  });
});

describe('lint, preview, diff, explain', () => {
  it('lint names the entity for each problem; removing a question a rule, view or carry-forward depends on names the dependants', async () => {
    ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
    const r = ok(await edit('innovation', 'ada', 1, { op: 'remove', collection: 'question', id: 'basics.usesAI' }));
    const errors = r.body.lint.errors as { rule: string; message: string; entity?: { kind: string; id: string } }[];
    expect(r.body.lint.canPublish).toBe(false);
    const dependants = errors.filter((e) => e.rule === 'unknown-question' && e.message.includes('basics.usesAI')).map((e) => `${e.entity?.kind}:${e.entity?.id}`);
    expect(dependants.length).toBeGreaterThan(0);
    expect(dependants.some((d) => d.startsWith('view:'))).toBe(true);
    expect(dependants.some((d) => d.startsWith('question:'))).toBe(true);
    const fresh = ok(await w.call('admin.draft.lint', 'ada', { params: { typeId: 'innovation' } }));
    expect(fresh.body.errors).toEqual(r.body.lint.errors);
    expect(fresh.body.revision).toBe(r.body.draft.revision);
  });

  it('preview: the draft definition is returned in full for the live form; diff lists what changed against the published version', async () => {
    ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { label: 'What would you call it?' } }));
    ok(await edit('innovation', 'ada', 2, { op: 'setVisibleWhen', questionId: 'sec.auditability', condition: { label: 'PHI', isTrue: { answer: 'basics.involvesPHI' } } }));
    const d = ok(await w.call('admin.draft.diff', 'ada', { params: { typeId: 'innovation' } }));
    expect(d.body).toMatchObject({ comparedTo: 1, diff: { isEmpty: false, counts: { added: 0, removed: 0, changed: 2 } } });
    expect(d.body.diff.entries.map((e: { kind: string; id: string; change: string }) => `${e.change} ${e.kind} ${e.id}`).sort()).toEqual(['changed question basics.title', 'changed question sec.auditability']);
    const g = await draft('innovation');
    expect(g.definition.questions.find((q: { id: string }) => q.id === 'basics.title').label).toBe('What would you call it?');
  });

  it('explain: the deciding leaves in plain language, on sample answers', async () => {
    ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
    const condition = { label: 'Patient information is involved', isTrue: { answer: 'basics.involvesPHI' } };
    const yes = ok(await w.call('admin.draft.explain', 'ada', { params: { typeId: 'innovation' }, body: { condition, answers: { 'basics.involvesPHI': true } } }));
    expect(yes.body.result).toBe(true);
    expect(yes.body.summary).toBe('The condition is met.');
    expect(yes.body.leaves).toHaveLength(1);
    expect(yes.body.leaves[0].text).toContain('Patient information is involved');
    expect(yes.body.leaves[0].text).toContain('was answered Yes');
    const none = ok(await w.call('admin.draft.explain', 'ada', { params: { typeId: 'innovation' }, body: { condition, answers: {} } }));
    expect(none.body.result).toBe('unknown');
    expect(none.body.leaves[0].text).toContain('has no answer');
    const all = ok(await w.call('admin.draft.explain', 'ada', { params: { typeId: 'innovation' }, body: { condition: { all: [condition, { isTrue: { answer: 'basics.usesAI' } }] }, answers: { 'basics.involvesPHI': false, 'basics.usesAI': true } } }));
    expect(all.body.result).toBe(false);
    expect(all.body.leaves).toHaveLength(1);
    const bad = await w.call('admin.draft.explain', 'ada', { params: { typeId: 'innovation' }, body: { condition: { isTrue: { answer: 'no.such' } }, answers: {} } });
    expect(bad.status).toBe(400);
  });
});

describe('publish', () => {
  it('is refused while lint reports errors: 422 listing each in plain words with its entity', async () => {
    ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
    const r = ok(await edit('innovation', 'ada', 1, { op: 'remove', collection: 'question', id: 'basics.usesAI' }));
    const refused = await w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: r.body.draft.revision, notes: 'x' } });
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe('UNPROCESSABLE');
    expect(refused.body.error.blockedBy.length).toBeGreaterThan(0);
    expect(refused.body.error.blockedBy.every((s: string) => /^[A-Z][a-z ]+ ".+": .+/.test(s))).toBe(true);
    expect(Object.keys(refused.body.error.fieldErrors).some((k) => k.startsWith('view:'))).toBe(true);
    expect((await w.rt.deps.definitions.getCatalogEntry('innovation'))!.publishedVersion).toBe(1);
  });

  it('succeeds when clean: version n+1, immutable; a request created before still reads version n', async () => {
    const created = ok(await w.call('submissions.create', 'sam', { body: { typeId: 'innovation' } }), 201);
    expect(created.body.definitionVersion ?? created.body.view?.definitionVersion).toBeDefined();
    const id = created.body.id ?? created.body.view?.id;

    const r = ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: this is the headline.' } }));
    const pub = ok(await w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: r.body.draft.revision, notes: 'Reworded the title help.', acknowledgeWarnings: true } }));
    expect(pub.body).toMatchObject({ typeId: 'innovation', version: 2, diffCounts: { added: 0, removed: 0, changed: 1 } });
    expect(pub.body.draft).toMatchObject({ dirty: false, basedOnVersion: 2 });

    // the new request gets version 2, the earlier one stays on 1
    const second = ok(await w.call('submissions.create', 'jamie', { body: { typeId: 'innovation' } }), 201);
    const versionOf = (b: { definitionVersion?: number; view?: { definitionVersion?: number } }) => b.definitionVersion ?? b.view?.definitionVersion;
    expect(versionOf(second.body)).toBe(2);
    const before = ok(await w.call('submissions.get', 'sam', { params: { id } }));
    expect(versionOf(before.body)).toBe(1);
    // version 1 is still there, unchanged, through the public route; version 2 has the new help
    const v1 = ok(await w.call('types.getDefinition', 'bea', { params: { typeId: 'innovation', version: '1' } }));
    const v2 = ok(await w.call('types.getDefinition', 'bea', { params: { typeId: 'innovation', version: '2' } }));
    expect(v1.body.definition.questions.find((q: { id: string }) => q.id === 'basics.title').help).not.toContain('headline');
    expect(v2.body.definition.questions.find((q: { id: string }) => q.id === 'basics.title').help).toContain('headline');

    // history
    const versions = ok(await w.call('admin.versions.list', 'ada', { params: { typeId: 'innovation' } })).body.items;
    expect(versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect(versions[0]).toMatchObject({ publishedBy: 'Ada Park', notes: 'Reworded the title help.', isLatest: true, diffCounts: { added: 0, removed: 0, changed: 1 } });
    expect(versions[1]).toMatchObject({ publishedBy: 'system:seed', isLatest: false });
    const detail = ok(await w.call('admin.versions.get', 'ada', { params: { typeId: 'innovation', version: '2' } }));
    expect(detail.body.diff.counts.changed).toBe(1);
    expect(ok(await w.call('admin.versions.get', 'ada', { params: { typeId: 'innovation', version: '1' } })).body.diff).toBeNull();
    expect((await w.call('admin.versions.get', 'ada', { params: { typeId: 'innovation', version: '9' } })).status).toBe(404);
  });

  it('needs the current revision (409 with it), nothing to publish is refused, and warnings need acknowledging', async () => {
    const r = ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { label: 'Project name' } }));
    const rev = r.body.draft.revision;
    const stale = await w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: rev - 1 } });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: rev });
    // an id-like label is a warning
    const w2 = ok(await edit('innovation', 'ada', rev, { op: 'update', collection: 'question', id: 'basics.title', set: { label: 'basics.title' } }));
    const warned = await w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: w2.body.draft.revision } });
    expect(warned.status).toBe(409);
    expect(warned.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(warned.body.error.blockedBy.length).toBeGreaterThan(0);
    // discard, then there is nothing to publish
    const d = ok(await w.call('admin.draft.discard', 'ada', { params: { typeId: 'innovation' } }));
    const none = await w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: d.body.draft.revision } });
    expect(none.status).toBe(409);
    expect(none.body.error.message).toContain('no changes');
  });

  it('of two concurrent publishes exactly one wins', async () => {
    const r = ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: once.' } }));
    const body = { baseRevision: r.body.draft.revision, notes: 'n' };
    const both = await Promise.all([w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body }), w.call('admin.draft.publish', 'ada2', { params: { typeId: 'innovation' }, body })]);
    expect(both.map((b) => b.status).sort()).toEqual([200, 409]);
    expect((await w.rt.deps.definitions.getCatalogEntry('innovation'))!.publishedVersion).toBe(2);
    expect(await w.rt.deps.definitions.listVersions('innovation')).toEqual([2, 1]);
  });
});

describe('discard', () => {
  it('resets only the draft: the published version, the catalog and existing requests are untouched', async () => {
    const before = JSON.stringify(await w.rt.deps.definitions.getPublished('innovation', 1));
    const created = ok(await w.call('submissions.create', 'sam', { body: { typeId: 'innovation' } }), 201);
    ok(await edit('innovation', 'ada', 0, { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: temp.' } }));
    const d = ok(await w.call('admin.draft.discard', 'ada', { params: { typeId: 'innovation' } }));
    expect(d.body.draft).toMatchObject({ dirty: false, basedOnVersion: 1, entityRevs: {} });
    expect(JSON.stringify(d.body.draft.definition)).toBe(before);
    expect(JSON.stringify(await w.rt.deps.definitions.getPublished('innovation', 1))).toBe(before);
    expect((await w.rt.deps.definitions.getCatalogEntry('innovation'))!.publishedVersion).toBe(1);
    expect(await w.rt.deps.definitions.listVersions('innovation')).toEqual([1]);
    expect(ok(await w.call('submissions.get', 'sam', { params: { id: created.body.id ?? created.body.view?.id } })).status).toBe(200);
    expect((await w.call('admin.types.list', 'ada')).body.items[0].hasUnpublishedChanges).toBe(false);
    expect((await w.call('admin.draft.discard', 'ada', { params: { typeId: 'legal' } })).body).toEqual({ typeId: 'legal', draft: null });
  });
});

describe('a second request type, through the API alone (definition-only change)', () => {
  it('is created, given a minimal definition, published, and a request is started and submitted on it, with no code change', async () => {
    const revision = await buildMinimalType(w, 'facilities', 'fac');
    const lint = ok(await w.call('admin.draft.lint', 'ada', { params: { typeId: 'facilities' } }));
    expect(lint.body.errors).toEqual([]);
    const pub = ok(await w.call('admin.draft.publish', 'ada', { params: { typeId: 'facilities' }, body: { baseRevision: revision, notes: 'First version.', acknowledgeWarnings: true } }));
    expect(pub.body.version).toBe(1);
    expect(ok(await w.call('types.list', 'sam')).body.items.find((t: { id: string }) => t.id === 'facilities')).toMatchObject({ startable: true, publishedVersion: 1, referencePrefix: 'FAC' });

    const started = ok(await w.call('submissions.create', 'sam', { body: { typeId: 'facilities' } }), 201);
    const id = started.body.id ?? started.body.view?.id;
    const version = started.body.version ?? started.body.view?.version;
    const saved = ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'v1', answers: { 'q.title': 'Fix the lobby door' }, commit: true, expectedVersion: version } }));
    const submitted = ok(await w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: saved.body.version } }));
    expect(submitted.body.reference).toMatch(/^FAC-\d{4}-0001$/);
    // the type's code is now fixed
    const entry = (await w.call('admin.types.list', 'ada')).body.items.find((t: { id: string }) => t.id === 'facilities');
    expect(entry.codeLocked).toBe(true);
    const refused = await w.call('admin.types.update', 'ada', { params: { typeId: 'facilities' }, body: { expectedVersion: entry.version, referencePrefix: 'FCL' } });
    expect(refused.status).toBe(409);
    void ROUND1_COMPLETE;
  });

  it('publishing an empty draft of a new type is refused with every missing piece named', async () => {
    ok(await w.call('admin.types.create', 'ada', { body: { id: 'facilities', label: 'Facilities', description: 'd', referencePrefix: 'FAC' } }), 201);
    const opened = ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'facilities' } }), 201);
    const refused = await w.call('admin.draft.publish', 'ada', { params: { typeId: 'facilities' }, body: { baseRevision: opened.body.draft.revision } });
    expect(refused.status).toBe(422);
    expect(refused.body.error.blockedBy.join(' ')).toContain('draft stage');
  });
});
