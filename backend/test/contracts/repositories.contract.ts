// Contract suite for the repositories built on the table: definitions, submissions and attention. It runs on
// `MemoryItemTable` and on DynamoDB Local, so create/commit/queries behave the same on both.
import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiSuggestion } from '@intake/shared/ports/ai';
import type { DomainReview } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { TableAttentionReader } from '../../src/adapters/table/repositories/TableAttentionReader.ts';
import { TableSuggestionRepository } from '../../src/adapters/table/repositories/TableSuggestionRepository.ts';
import { suggestionId } from '../../src/ai/suggestionIds.ts';
import { TableDefinitionRepository } from '../../src/adapters/table/repositories/TableDefinitionRepository.ts';
import { TableSubmissionRepository } from '../../src/adapters/table/repositories/TableSubmissionRepository.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { makeAggregate, makeEvent, newId } from '../helpers/aggregates.ts';
import { SequenceIds, SteppedClock } from '../helpers/fakes.ts';

interface Env {
  table: ItemTable;
  dispose: () => Promise<void>;
}

const review = (domain: string, status: DomainReview['status'] = 'awaiting', extra: Partial<DomainReview> = {}): DomainReview => ({
  domain,
  status,
  openedAt: '2026-01-06T10:00:00.000Z',
  ...extra,
});

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected a rejection');
}

export function runRepositoryContract(name: string, make: () => Promise<Env>): void {
  describe(`Repository contract: ${name}`, () => {
    let env: Env;
    let definitions: TableDefinitionRepository;
    let subs: TableSubmissionRepository;
    let attention: TableAttentionReader;

    beforeEach(async () => {
      env = await make();
      definitions = new TableDefinitionRepository(env.table, new SteppedClock(), new SequenceIds('D'));
      subs = new TableSubmissionRepository(env.table, definitions);
      attention = new TableAttentionReader(env.table);
      return () => env.dispose();
    });

    const seeded = async (): Promise<void> => {
      await bootstrapDefinitions({ definitions, store: definitions });
    };

    describe('definitions', () => {
      it('bootstrap fills an empty store: nine types, all published as version 1', async () => {
        const result = await bootstrapDefinitions({ definitions, store: definitions });
        expect(result.catalogCreated).toEqual(['innovation', 'security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement']);
        expect(result.published).toEqual(['innovation', 'security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement'].map((typeId) => ({ typeId, version: 1 })));
        const catalog = await definitions.listCatalog();
        expect(catalog.map((c) => [c.id, c.publishedVersion])).toEqual(['innovation', 'security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement'].map((id) => [id, 1]));
        expect((await definitions.getPublished('innovation'))?.version).toBe(1);
        expect((await definitions.getPublished('innovation', 1))?.typeId).toBe('innovation');
        expect((await definitions.getPublished('legal'))?.version).toBe(1);
        expect(await definitions.getPublished('innovation', 2)).toBeNull();
        expect(await definitions.listVersions('innovation')).toEqual([1]);
      });

      it('bootstrap twice leaves the same state: version still 1, nothing created or published again', async () => {
        await seeded();
        const before = await definitions.listCatalog();
        const again = await bootstrapDefinitions({ definitions, store: definitions });
        expect(again).toEqual({ catalogCreated: [], published: [] });
        expect(await definitions.listCatalog()).toEqual(before);
        expect(await definitions.listVersions('innovation')).toEqual([1]);
      });

      it('catalog: a stale version is a conflict; the prefix is fixed once the first request exists; publish state is never taken from the caller', async () => {
        const entry = { id: 'x1', label: 'X', description: 'd', referencePrefix: 'XX', order: 9, publishedVersion: 5, version: 99 };
        const created = await definitions.putCatalogEntry(entry, null);
        expect(created).toMatchObject({ publishedVersion: null, version: 1 });
        expect(await rejection(definitions.putCatalogEntry(entry, null))).toBeInstanceOf(ConflictError);
        const second = await definitions.putCatalogEntry({ ...created, label: 'X2' }, 1);
        expect(second.version).toBe(2);
        expect(await rejection(definitions.putCatalogEntry({ ...created, label: 'X3' }, 1))).toBeInstanceOf(ConflictError);
        // firstRequestAt is set by the first request; simulate it through a direct write of the same shape
        await env.table.transact([{ kind: 'put', item: { pk: 'CATALOG', sk: 'RTYPE#x1', id: 'x1', label: 'X2', description: 'd', referencePrefix: 'XX', order: 9, publishedVersion: 0, firstRequestAt: '2026-01-05T00:00:00.000Z', version: 2 } }]);
        expect(await rejection(definitions.putCatalogEntry({ ...second, referencePrefix: 'YY' }, 2))).toBeInstanceOf(ConflictError);
        expect((await definitions.putCatalogEntry({ ...second, label: 'X4' }, 2)).firstRequestAt).toBe('2026-01-05T00:00:00.000Z');
      });

      it('drafts: create, stale revision refused; a dirty draft is on the admin attention list until published', async () => {
        await seeded();
        const base = (await definitions.getPublished('innovation'))!;
        const draft = { typeId: 'innovation', body: base, basedOnVersion: 1, revision: 0, dirty: true, updatedBy: 'ada', updatedAt: '2026-02-01T00:00:00.000Z' };
        expect(await definitions.getDraft('innovation')).toBeNull();
        const saved = await definitions.saveDraft(draft, null);
        expect(saved.revision).toBe(1);
        expect(await rejection(definitions.saveDraft(draft, null))).toBeInstanceOf(ConflictError);
        expect(await rejection(definitions.saveDraft(draft, 5))).toBeInstanceOf(ConflictError);
        expect((await definitions.getDraft('innovation'))?.body.typeId).toBe('innovation');
        const admin = { oid: 'someone-else', roles: ['admin'] };
        const waiting = await attention.list(admin);
        expect(waiting.filter((a) => a.kind === 'definitionDraft' && a.typeId === 'innovation')).toHaveLength(1);
        expect(await attention.count(admin)).toBeGreaterThanOrEqual(1);
        // only the administrator role sees it
        expect((await attention.list({ oid: 'x', roles: ['ba'] })).some((a) => a.kind === 'definitionDraft')).toBe(false);

        const v2 = await definitions.publish('innovation', { ...base, version: 99 }, 1, 'second', 'ada');
        expect(v2).toBe(2);
        expect(await definitions.listVersions('innovation')).toEqual([2, 1]);
        expect((await definitions.getPublished('innovation'))?.version).toBe(2);
        expect((await definitions.getCatalogEntry('innovation'))?.publishedVersion).toBe(2);
        const cleared = await definitions.getDraft('innovation');
        expect(cleared).toMatchObject({ dirty: false, basedOnVersion: 2 });
        expect((await attention.list(admin)).some((a) => a.kind === 'definitionDraft' && a.typeId === 'innovation')).toBe(false);
      });

      it('publish: a wrong expected version is refused; two concurrent publishes give exactly one conflict', async () => {
        await seeded();
        const base = (await definitions.getPublished('innovation'))!;
        expect(await rejection(definitions.publish('innovation', base, 0, 'n', 'ada'))).toBeInstanceOf(ConflictError);
        expect(await rejection(definitions.publish('nope', base, null, 'n', 'ada'))).toBeInstanceOf(ConflictError);
        const results = await Promise.allSettled([
          definitions.publish('innovation', base, 1, 'a', 'ada'),
          definitions.publish('innovation', base, 1, 'b', 'ada'),
        ]);
        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        expect(failed).toHaveLength(1);
        expect(failed[0]?.reason).toBeInstanceOf(ConflictError);
        expect(await definitions.listVersions('innovation')).toEqual([2, 1]);
      });

      it('T15: entity revisions round-trip; version records carry who, when, why and the diff counts; publish can insist on the draft revision', async () => {
        await seeded();
        const base = (await definitions.getPublished('innovation'))!;
        const entityRevs = { 'question:basics.title': { rev: 1, by: 'Ada', at: '2026-02-01T00:00:00.000Z' } };
        const saved = await definitions.saveDraft({ typeId: 'innovation', body: base, basedOnVersion: 1, revision: 0, dirty: true, updatedBy: 'ada', updatedAt: '2026-02-01T00:00:00.000Z', entityRevs }, null);
        expect((await definitions.getDraft('innovation'))?.entityRevs).toEqual(entityRevs);
        // a draft that never had a typed edit has none
        expect((await definitions.listVersionRecords('innovation')).map((r) => [r.version, r.publishedBy, r.notes])).toEqual([[1, 'system:seed', 'The first version. It came with the app.']]);
        const extra = { diffSummary: { added: 1, removed: 2, changed: 3 } };
        expect(await rejection(definitions.publish('innovation', base, 1, 'n', 'ada', { ...extra, expectedDraftRevision: saved.revision + 1 }))).toBeInstanceOf(ConflictError);
        expect(await definitions.listVersions('innovation')).toEqual([1]);
        await definitions.publish('innovation', base, 1, 'Second.', 'ada', { ...extra, expectedDraftRevision: saved.revision });
        const records = await definitions.listVersionRecords('innovation');
        expect(records.map((r) => r.version)).toEqual([2, 1]);
        expect(records[0]).toMatchObject({ publishedBy: 'ada', notes: 'Second.', diffSummary: { added: 1, removed: 2, changed: 3 } });
        expect(records[1]?.diffSummary).toBeUndefined();
        expect((await definitions.getDraft('innovation'))?.entityRevs).toEqual(entityRevs);
      });

      it('T15: markFirstRequest sets firstRequestAt once, keeps the first time, and fixes the code; a missing type is a conflict', async () => {
        await seeded();
        expect((await definitions.getCatalogEntry('innovation'))?.firstRequestAt).toBeUndefined();
        const first = await definitions.markFirstRequest('innovation', '2026-03-01T00:00:00.000Z');
        expect(first.firstRequestAt).toBe('2026-03-01T00:00:00.000Z');
        const again = await definitions.markFirstRequest('innovation', '2026-04-01T00:00:00.000Z');
        expect(again.firstRequestAt).toBe('2026-03-01T00:00:00.000Z');
        expect(again.version).toBe(first.version);
        expect(await rejection(definitions.putCatalogEntry({ ...again, referencePrefix: 'ZZ' }, again.version))).toBeInstanceOf(ConflictError);
        expect(await rejection(definitions.markFirstRequest('nope', '2026-03-01T00:00:00.000Z'))).toBeInstanceOf(ConflictError);
        // concurrent marks: all settle, the catalog row ends with one first time
        await definitions.putCatalogEntry({ id: 'x2', label: 'X', description: 'd', referencePrefix: 'XQ', order: 9, publishedVersion: null, version: 1 }, null);
        const marks = await Promise.all(['a', 'b', 'c'].map((c, i) => definitions.markFirstRequest('x2', `2026-03-0${i + 1}T00:00:00.000Z`)));
        const final = (await definitions.getCatalogEntry('x2'))!.firstRequestAt;
        expect(final).toBeDefined();
        expect(marks.every((m) => m.firstRequestAt === final)).toBe(true);
      });
    });

    describe('submissions', () => {
      it('create: visible in listByUser (newest first) and loadable; a duplicate id is a conflict', async () => {
        await seeded();
        const oid = `oid-${newId()}`;
        const submitter = { oid, name: 'Sam', email: 's@example.test' };
        const a = makeAggregate({ submitter, title: 'First', updatedAt: '2026-01-05T09:00:00.000Z' });
        const b = makeAggregate({ submitter, title: 'Second', updatedAt: '2026-01-05T10:00:00.000Z' });
        await subs.create(a, [makeEvent(a)]);
        await subs.create(b, [makeEvent(b)]);
        const mine = await subs.listByUser(oid);
        expect(mine.items.map((s) => s.title)).toEqual(['Second', 'First']);
        expect(mine.items[0]).toMatchObject({ id: b.id, typeId: 'innovation', stage: 'draft', submitterName: 'Sam', definitionVersion: 1, finalDomains: [], version: b.version });
        expect(mine.cursor).toBeUndefined();
        const loaded = await subs.load(a.id);
        expect(loaded).toEqual(a);
        expect(await subs.load('missing')).toBeNull();
        expect(await rejection(subs.create(a, []))).toBeInstanceOf(ConflictError);
        expect((await subs.history(a.id, { staff: true })).items).toHaveLength(1);
        const p1 = await subs.listByUser(oid, { limit: 1 });
        expect(p1.items).toHaveLength(1);
        const p2 = await subs.listByUser(oid, { limit: 1, ...(p1.cursor ? { cursor: p1.cursor } : {}) });
        expect(p2.items.map((s) => s.title)).toEqual(['First']);
        expect(p2.cursor).toBeUndefined();
      });

      it('submit: the request leaves draft, appears in listByStage(triage) and the BA attention list, and leaves the owner draft prompt', async () => {
        await seeded();
        const oid = `oid-${newId()}`;
        const draft = makeAggregate({ submitter: { oid, name: 'Sam', email: 's@example.test' } });
        await subs.create(draft, []);
        expect((await attention.list({ oid, roles: ['submitter'] })).map((a) => a.kind)).toEqual(['submission:draft']);
        expect((await subs.listByStage('innovation', 'draft')).items.map((s) => s.id)).toContain(draft.id);

        const submitted = await subs.commit(
          { ...draft, stage: 'triage', previousStage: 'draft', stageEnteredAt: '2026-01-06T09:00:00.000Z', updatedAt: '2026-01-06T09:00:00.000Z', reference: 'INN-2026-0001' },
          1,
          [makeEvent(draft, { action: 'submit', fromStage: 'draft', toStage: 'triage' })],
        );
        expect(submitted.version).toBe(2);
        expect((await subs.listByStage('innovation', 'triage')).items.map((s) => s.id)).toContain(draft.id);
        expect((await subs.listByStage('innovation', 'draft')).items.map((s) => s.id)).not.toContain(draft.id);
        const ba = await attention.list({ oid: 'ba-1', roles: ['ba'] });
        expect(ba.find((a) => a.submissionId === draft.id)).toMatchObject({ target: 'ROLE#ba', kind: 'submission:triage', typeId: 'innovation', title: 'A synthetic idea' });
        expect(await attention.list({ oid, roles: ['submitter'] })).toEqual([]);
        expect(await attention.count({ oid: 'ba-1', roles: ['ba'] })).toBe(ba.length);
        expect(await subs.findIdByReference('INN-2026-0001')).toBe(draft.id);
        expect((await subs.load(draft.id))?.reference).toBe('INN-2026-0001');
      });

      it('an assigned request goes to the assignee, not the shared BA list', async () => {
        await seeded();
        const a = makeAggregate({ stage: 'triage', assignee: { oid: 'oid-bea', name: 'Bea' } });
        await subs.create(a, []);
        expect((await attention.list({ oid: 'oid-bea', roles: ['ba'] })).filter((i) => i.submissionId === a.id)).toHaveLength(1);
        expect((await attention.list({ oid: 'oid-ana', roles: ['ba'] })).filter((i) => i.submissionId === a.id)).toEqual([]);
      });

      it('concurrent commits from the same version: exactly one succeeds, the other gets a ConflictError', async () => {
        await seeded();
        const a = makeAggregate();
        await subs.create(a, []);
        const results = await Promise.allSettled([
          subs.commit({ ...a, title: 'Writer one' }, 1, [makeEvent(a, { action: 'one' })]),
          subs.commit({ ...a, title: 'Writer two' }, 1, [makeEvent(a, { action: 'two' })]),
        ]);
        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        expect(failed).toHaveLength(1);
        expect(failed[0]?.reason).toBeInstanceOf(ConflictError);
        const loaded = await subs.load(a.id);
        expect(loaded?.version).toBe(2);
        // the losing writer's history event was not written
        expect((await subs.history(a.id, { staff: true })).items).toHaveLength(1);
      });

      it('a stale commit reports the current version and writes nothing', async () => {
        await seeded();
        const a = makeAggregate();
        await subs.create(a, []);
        await subs.commit({ ...a, title: 'v2' }, 1, []);
        const err = await rejection(subs.commit({ ...a, title: 'stale' }, 1, [makeEvent(a)]));
        expect(err).toBeInstanceOf(ConflictError);
        expect((err as ConflictError).currentVersion).toBe(2);
        expect((await subs.load(a.id))?.title).toBe('v2');
        expect((await subs.history(a.id, { staff: true })).items).toEqual([]);
        expect(await rejection(subs.commit(makeAggregate(), 1, []))).toBeInstanceOf(ConflictError);
      });

      it('commit with decided suggestions writes the root, the event and every decision together, or none of them', async () => {
        await seeded();
        const a = makeAggregate();
        await subs.create(a, []);
        const job = 'CONTRACTJOB00000000000000A';
        const sug = (n: number): AiSuggestion => ({ id: suggestionId(job, n), submissionId: a.id, jobId: job, task: 'prefill', payload: { questionId: 'basics.title', value: `T${n}`, quote: 'q' }, verified: true });
        const store = new TableSuggestionRepository(env.table);
        await store.putMany([sug(1), sug(2), sug(3)]);
        const decision = { by: 'oid-x', at: '2026-01-06T09:00:00.000Z', accepted: true, outcome: 'accepted' as const };
        const decided = (n: number): AiSuggestion => ({ ...sug(n), decision });

        // One of them is decided by someone else first: the whole commit fails and writes nothing.
        await store.decide(a.id, sug(2).id, { ...decision, accepted: false, outcome: 'rejected' });
        const err = await rejection(subs.commit({ ...a, title: 'Batch' }, 1, [makeEvent(a, { action: 'aiSuggestionsDecided' })], [], [decided(1), decided(2), decided(3)]));
        expect(err).toBeInstanceOf(ConflictError);
        // The root is unchanged, so the caller can tell this from a stale version and judge the batch again.
        expect((err as ConflictError).currentVersion).toBeUndefined();
        expect((await subs.load(a.id))).toMatchObject({ version: 1, title: 'A synthetic idea' });
        expect((await subs.history(a.id, { staff: true })).items).toEqual([]);
        const after = Object.fromEntries((await store.list(a.id)).map((s) => [s.id, s.decision?.outcome]));
        expect(after).toEqual({ [sug(1).id]: undefined, [sug(2).id]: 'rejected', [sug(3).id]: undefined });

        // Without the competing decision they land with the root and the event.
        const committed = await subs.commit({ ...a, title: 'Batch' }, 1, [makeEvent(a, { action: 'aiSuggestionsDecided' })], [], [decided(1), decided(3)]);
        expect(committed.version).toBe(2);
        expect((await subs.load(a.id))?.title).toBe('Batch');
        expect((await subs.history(a.id, { staff: true })).items.map((e) => e.action)).toEqual(['aiSuggestionsDecided']);
        const done = Object.fromEntries((await store.list(a.id)).map((s) => [s.id, s.decision?.outcome]));
        expect(done).toEqual({ [sug(1).id]: 'accepted', [sug(2).id]: 'rejected', [sug(3).id]: 'accepted' });
        // A suggestion cannot be decided twice, not even by a later commit.
        expect(await rejection(subs.commit({ ...committed, title: 'Again' }, 2, [], [], [decided(1)]))).toBeInstanceOf(ConflictError);
        expect((await subs.load(a.id))?.version).toBe(2);
      });

      it('a reference is written once and cannot be taken by a second request', async () => {
        await seeded();
        const a = makeAggregate({ reference: 'INN-2026-0042' });
        const b = makeAggregate();
        await subs.create(a, []);
        await subs.create(b, []);
        expect(await subs.findIdByReference('INN-2026-0042')).toBe(a.id);
        const again = await subs.commit({ ...a, title: 'again' }, 1, []);
        expect(again.version).toBe(2);
        expect(await rejection(subs.commit({ ...b, reference: 'INN-2026-0042' }, 1, []))).toBeInstanceOf(ConflictError);
        expect((await subs.load(b.id))?.reference).toBeUndefined();
        expect(await subs.findIdByReference('INN-2026-9999')).toBeNull();
      });

      it('domain reviews: opening them lists the request in each domain queue and on each domain attention list; sign-off removes it', async () => {
        await seeded();
        const a = makeAggregate({ stage: 'assessment' });
        await subs.create(a, []);
        const routed = {
          ...a,
          stage: 'domainReview',
          stageEnteredAt: '2026-01-07T09:00:00.000Z',
          updatedAt: '2026-01-07T09:00:00.000Z',
          extra: { routing: { results: [{ domain: 'security', final: true }, { domain: 'legal', final: true }, { domain: 'data', final: false }] } },
          domainReviews: [review('security'), review('legal', 'awaiting', { assignee: { oid: 'oid-lena', name: 'Lena', at: '2026-01-07T09:30:00.000Z' } })],
        };
        const committed = await subs.commit(routed, 1, [makeEvent(a, { action: 'sendToDomains', visibility: 'staff' })]);
        const q = await subs.listByDomain('innovation', 'security', 'awaiting');
        expect(q.items.map((s) => s.id)).toContain(a.id);
        expect(q.items.find((s) => s.id === a.id)).toMatchObject({ stage: 'domainReview', finalDomains: ['security', 'legal'] });
        expect((await subs.listByDomain('innovation', 'legal', 'awaiting')).items.map((s) => s.id)).toContain(a.id);
        expect((await subs.listByDomain('innovation', 'data', 'awaiting')).items.map((s) => s.id)).not.toContain(a.id);
        expect((await attention.list({ oid: 'r1', roles: ['domain:security'] })).some((i) => i.submissionId === a.id && i.kind === 'domainReview')).toBe(true);
        // legal was assigned to a person, so it is on theirs and not the shared legal queue
        expect((await attention.list({ oid: 'r2', roles: ['domain:legal'] })).some((i) => i.submissionId === a.id)).toBe(false);
        expect((await attention.list({ oid: 'oid-lena', roles: ['domain:legal'] })).some((i) => i.submissionId === a.id)).toBe(true);
        // the request itself waits on the routed domains, so it is nobody's BA attention
        expect((await attention.list({ oid: 'ba-1', roles: ['ba'] })).some((i) => i.submissionId === a.id && i.kind.startsWith('submission'))).toBe(false);
        expect((await subs.load(a.id))?.domainReviews).toHaveLength(2);

        const signed = {
          ...committed,
          domainReviews: [review('security', 'signedOff', { signedOffBy: 'Dana', signedOffAt: '2026-01-08T09:00:00.000Z' }), committed.domainReviews[1] as DomainReview],
        };
        await subs.commit(signed, 2, [makeEvent(a, { action: 'signOff', domain: 'security' })]);
        expect((await subs.listByDomain('innovation', 'security', 'awaiting')).items.map((s) => s.id)).not.toContain(a.id);
        expect((await subs.listByDomain('innovation', 'security', 'signedOff')).items.map((s) => s.id)).toContain(a.id);
        expect((await attention.list({ oid: 'r1', roles: ['domain:security'] })).some((i) => i.submissionId === a.id)).toBe(false);
        expect((await subs.load(a.id))?.domainReviews.find((r) => r.domain === 'security')).toMatchObject({ status: 'signedOff', signedOffBy: 'Dana' });
      });

      it('a decision stays on the owner attention list until it is seen', async () => {
        await seeded();
        const oid = `oid-${newId()}`;
        const a = makeAggregate({ stage: 'governance', submitter: { oid, name: 'Sam', email: 's@example.test' } });
        await subs.create(a, []);
        const decided = await subs.commit({ ...a, stage: 'decided', stageEnteredAt: '2026-01-09T09:00:00.000Z' }, 1, []);
        expect((await attention.list({ oid, roles: [] })).map((i) => i.kind)).toEqual(['submission:decided']);
        await subs.commit({ ...decided, extra: { decisionSeenAt: '2026-01-10T09:00:00.000Z' } }, 2, []);
        expect(await attention.list({ oid, roles: [] })).toEqual([]);
      });

      it('attention only ever returns the caller own targets', async () => {
        await seeded();
        const mine = makeAggregate();
        const theirs = makeAggregate();
        await subs.create(mine, []);
        await subs.create(theirs, []);
        const list = await attention.list({ oid: mine.submitter.oid, roles: ['submitter'] });
        expect(list.map((i) => i.submissionId)).toEqual([mine.id]);
        expect(await attention.count({ oid: mine.submitter.oid, roles: ['submitter'] })).toBe(1);
      });

      it('history: oldest first, staff events hidden from the submitter, paged exactly, and each event is written once', async () => {
        await seeded();
        const a = makeAggregate();
        const events = [
          makeEvent(a, { at: '2026-01-05T09:00:01.000Z', action: 'created' }),
          makeEvent(a, { at: '2026-01-05T09:00:02.000Z', action: 'ai', visibility: 'staff' }),
          makeEvent(a, { at: '2026-01-05T09:00:03.000Z', action: 'submit' }),
          makeEvent(a, { at: '2026-01-05T09:00:04.000Z', action: 'flag', visibility: 'staff' }),
          makeEvent(a, { at: '2026-01-05T09:00:05.000Z', action: 'requestInfo' }),
        ];
        await subs.create(a, events);
        expect((await subs.history(a.id, { staff: true })).items.map((e) => e.action)).toEqual(['created', 'ai', 'submit', 'flag', 'requestInfo']);
        expect((await subs.history(a.id, { staff: false })).items.map((e) => e.action)).toEqual(['created', 'submit', 'requestInfo']);
        const p1 = await subs.history(a.id, { staff: false }, { limit: 2 });
        expect(p1.items.map((e) => e.action)).toEqual(['created', 'submit']);
        expect(p1.cursor).toBeDefined();
        const p2 = await subs.history(a.id, { staff: false }, { limit: 2, ...(p1.cursor ? { cursor: p1.cursor } : {}) });
        expect(p2.items.map((e) => e.action)).toEqual(['requestInfo']);
        expect(p2.cursor).toBeUndefined();
        expect(await rejection(subs.commit(a, 1, [events[0]!]))).toBeInstanceOf(ConflictError);
        await expect(subs.commit(a, 1, [makeEvent({ id: 'other', typeId: 'innovation' })])).rejects.toThrow();
      });

      describe('counts (D-52): a total equals the number of items reached by paging to the end', () => {
        const pageAll = async <T>(next: (cursor?: string) => Promise<{ items: T[]; cursor?: string }>): Promise<T[]> => {
          const out: T[] = [];
          let cursor: string | undefined;
          do {
            const p = await next(cursor);
            out.push(...p.items);
            cursor = p.cursor;
          } while (cursor);
          return out;
        };

        it('countByUser counts the person own requests (drafts included) and nobody else', async () => {
          await seeded();
          const oid = `oid-${newId()}`;
          const me = { oid, name: 'Sam', email: 's@example.test' };
          for (let i = 0; i < 7; i += 1) {
            await subs.create(makeAggregate({ submitter: me, title: `Mine ${i}`, stage: i % 2 ? 'triage' : 'draft', updatedAt: `2026-01-05T09:00:0${i}.000Z` }), []);
          }
          await subs.create(makeAggregate({ title: 'Someone else' }), []);
          expect(await subs.countByUser(oid)).toBe(7);
          const reached = await pageAll((cursor) => subs.listByUser(oid, { limit: 3, ...(cursor ? { cursor } : {}) }));
          expect(reached).toHaveLength(7);
          expect(await subs.countByUser(`oid-${newId()}`)).toBe(0);
        });

        it('countByStage counts one type and stage; with an assignee it counts what that person holds', async () => {
          await seeded();
          const assigned = (oid: string, name: string) => ({ oid, name });
          const ids: string[] = [];
          for (let i = 0; i < 9; i += 1) {
            const a = makeAggregate({
              stage: 'triage',
              stageEnteredAt: `2026-01-06T09:00:0${i}.000Z`,
              ...(i % 3 === 0 ? { assignee: assigned('oid-bea', 'Bea') } : i % 3 === 1 ? { assignee: assigned('oid-ana', 'Ana') } : {}),
            });
            ids.push(a.id);
            await subs.create(a, []);
          }
          await subs.create(makeAggregate({ stage: 'assessment' }), []);
          const before = await subs.countByStage('innovation', 'triage');
          expect(before).toBeGreaterThanOrEqual(9);
          const reached = await pageAll((cursor) => subs.listByStage('innovation', 'triage', { limit: 4, ...(cursor ? { cursor } : {}) }));
          expect(reached).toHaveLength(before);
          const mineReached = reached.filter((s) => s.assigneeOid === 'oid-bea');
          expect(mineReached).toHaveLength(3);
          expect(await subs.countByStage('innovation', 'triage', { assigneeOid: 'oid-bea' })).toBe(3);
          expect(await subs.countByStage('innovation', 'triage', { assigneeOid: 'oid-nobody' })).toBe(0);
        });

        it('countHistory counts every event for staff and only the ones a submitter may see for a submitter', async () => {
          await seeded();
          const a = makeAggregate();
          const events = [
            makeEvent(a, { at: '2026-01-05T09:00:01.000Z', action: 'created' }),
            makeEvent(a, { at: '2026-01-05T09:00:02.000Z', action: 'ai', visibility: 'staff' }),
            makeEvent(a, { at: '2026-01-05T09:00:03.000Z', action: 'submit' }),
            makeEvent(a, { at: '2026-01-05T09:00:04.000Z', action: 'flag', visibility: 'staff' }),
            makeEvent(a, { at: '2026-01-05T09:00:05.000Z', action: 'requestInfo' }),
            makeEvent(a, { at: '2026-01-05T09:00:06.000Z', action: 'note', visibility: 'staff' }),
            makeEvent(a, { at: '2026-01-05T09:00:07.000Z', action: 'reply' }),
          ];
          await subs.create(a, events);
          expect(await subs.countHistory(a.id, { staff: true })).toBe(7);
          expect(await subs.countHistory(a.id, { staff: false })).toBe(4);
          for (const staff of [true, false]) {
            const reached = await pageAll((cursor) => subs.history(a.id, { staff }, { limit: 2, ...(cursor ? { cursor } : {}) }));
            expect(reached).toHaveLength(await subs.countHistory(a.id, { staff }));
          }
          expect(await subs.countHistory(newId(), { staff: true })).toBe(0);
          expect(await subs.countHistory(newId(), { staff: false })).toBe(0);
        });

        it('a long history counts exactly for a submitter even when staff events dominate it', async () => {
          await seeded();
          const a = makeAggregate();
          const events = Array.from({ length: 60 }, (_, i) =>
            makeEvent(a, { at: `2026-01-05T10:${String(i).padStart(2, '0')}:00.000Z`, action: `e${i}`, visibility: i % 5 === 0 ? 'all' : 'staff' }),
          );
          await subs.create(a, events);
          expect(await subs.countHistory(a.id, { staff: true })).toBe(60);
          expect(await subs.countHistory(a.id, { staff: false })).toBe(12);
          const reached = await pageAll((cursor) => subs.history(a.id, { staff: false }, { limit: 5, ...(cursor ? { cursor } : {}) }));
          expect(reached).toHaveLength(12);
        });
      });

      it('reference sequence numbers are distinct under concurrency and separate per type and year', async () => {
        const type = `t${newId().toLowerCase()}`;
        const nums = await Promise.all(Array.from({ length: 8 }, () => subs.nextReferenceSequence(type, 2026)));
        expect([...nums].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        expect(await subs.nextReferenceSequence(type, 2027)).toBe(1);
        expect(await subs.nextReferenceSequence(`${type}x`, 2026)).toBe(1);
      });

      it('a commit that hands out a reference number moves the counter with it, and one that lost the number changes nothing', async () => {
        await seeded();
        const type = 'innovation';
        const year = 2031;
        const d1 = makeAggregate({ stage: 'draft' });
        const d2 = makeAggregate({ stage: 'draft' });
        await subs.create(d1, [makeEvent(d1)]);
        await subs.create(d2, [makeEvent(d2)]);
        expect(await subs.currentReferenceSequence(type, year)).toBe(0);
        const take = (d: typeof d1, seq: number) => subs.commit({ ...d, stage: 'triage', previousStage: 'draft', reference: `INN-${year}-${String(seq).padStart(4, '0')}` }, 1, [], [], [], { reference: { typeId: type, year, sequence: seq } });
        await take(d1, 1);
        expect(await subs.currentReferenceSequence(type, year)).toBe(1);
        // d2 proposed number 1 as well (it read the counter before d1 committed): refused, nothing written, no number burned.
        expect(await rejection(take(d2, 1))).toBeInstanceOf(ConflictError);
        expect(await subs.currentReferenceSequence(type, year)).toBe(1);
        expect((await subs.load(d2.id))?.version).toBe(1);
        await take(d2, 2);
        expect(await subs.currentReferenceSequence(type, year)).toBe(2);
      });

      it('every write carries all index keys: the item is found through each index it belongs to', async () => {
        await seeded();
        const a = makeAggregate({ stage: 'triage', domainReviews: [review('ai')] });
        await subs.create(a, [makeEvent(a)]);
        const root = await env.table.get({ pk: `SUB#${a.id}`, sk: 'AGG#META' });
        expect(root).toMatchObject({
          gsi1pk: `USER#${a.submitter.oid}`,
          gsi1sk: `${a.updatedAt}#${a.id}`,
          gsi2pk: 'STAGE#innovation#triage',
          gsi2sk: `${a.stageEnteredAt}#${a.id}`,
          gsi5pk: 'ATTN#ROLE#ba',
          gsi5sk: `${a.stageEnteredAt}#${a.id}`,
        });
        const dr = await env.table.get({ pk: `SUB#${a.id}`, sk: 'AGG#DOMAIN#ai' });
        expect(dr).toMatchObject({ gsi3pk: 'DOMAIN#innovation#ai#awaiting', gsi3sk: `2026-01-06T10:00:00.000Z#${a.id}`, gsi5pk: 'ATTN#ROLE#domain:ai' });
        const ev = (await env.table.query({ pk: `SUB#${a.id}`, sk: { beginsWith: 'EVT#' } })).items[0];
        expect(ev).toMatchObject({ gsi4pk: 'ACT#innovation#2026-01' });
      });
    });
  });
}
