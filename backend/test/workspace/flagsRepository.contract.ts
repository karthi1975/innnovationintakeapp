// Contract for misroute-flag persistence and the queue's projected assignee (T13). Runs on MemoryItemTable and,
// when DYNAMODB_LOCAL_ENDPOINT is set, on DynamoDB Local.
import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import type { MisrouteFlagRecord } from '@intake/shared/ports/flags';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { TableAttentionReader } from '../../src/adapters/table/repositories/TableAttentionReader.ts';
import { TableDefinitionRepository } from '../../src/adapters/table/repositories/TableDefinitionRepository.ts';
import { TableSubmissionRepository } from '../../src/adapters/table/repositories/TableSubmissionRepository.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { makeAggregate, makeEvent, newId } from '../helpers/aggregates.ts';
import { SequenceIds, SteppedClock } from '../helpers/fakes.ts';

interface Env {
  table: ItemTable;
  dispose: () => Promise<void>;
}

const flag = (id: string, over: Partial<MisrouteFlagRecord> = {}): MisrouteFlagRecord => ({
  id,
  domain: 'legal',
  reason: 'There is no agreement in this request.',
  by: { oid: 'oid-lena', name: 'Lena Fox' },
  at: '2026-01-06T10:00:00.000Z',
  status: 'open',
  version: 0,
  ...over,
});

export function runFlagsContract(name: string, make: () => Promise<Env>): void {
  describe(`Misroute flags and assignee projection: ${name}`, () => {
    let env: Env;
    let subs: TableSubmissionRepository;
    let attention: TableAttentionReader;

    beforeEach(async () => {
      env = await make();
      const definitions = new TableDefinitionRepository(env.table, new SteppedClock(), new SequenceIds('D'));
      subs = new TableSubmissionRepository(env.table, definitions);
      attention = new TableAttentionReader(env.table);
      await bootstrapDefinitions({ definitions, store: definitions });
      return () => env.dispose();
    });

    const domainReviewRequest = async (over = {}) => {
      const agg = makeAggregate({ stage: 'domainReview', previousStage: 'assessment', domainReviews: [{ domain: 'legal', status: 'awaiting', openedAt: '2026-01-06T09:00:00.000Z' }], ...over });
      await subs.create(agg, []);
      return agg;
    };

    it('putFlag creates a flag without touching the root version, with its own event; a repeat create conflicts', async () => {
      const agg = await domainReviewRequest();
      const saved = await subs.putFlag(agg.id, { flag: flag('F1'), expectedVersion: null }, [makeEvent(agg, { action: 'misrouteFlagRaised', visibility: 'staff' })]);
      expect(saved.version).toBe(1);
      expect((await subs.load(agg.id))?.version).toBe(1);
      expect(await subs.listMisrouteFlags(agg.id)).toEqual([{ ...flag('F1'), version: 1 }]);
      expect((await subs.history(agg.id, { staff: true })).items.map((e) => e.action)).toEqual(['misrouteFlagRaised']);
      await expect(subs.putFlag(agg.id, { flag: flag('F1'), expectedVersion: null }, [])).rejects.toBeInstanceOf(ConflictError);
    });

    it('a commit guarded by the flag count fails once a flag was raised after the count was read; resolving a flag does not count (M4)', async () => {
      const agg = await domainReviewRequest();
      const raiseFlag = () => subs.putFlag(agg.id, { flag: flag(`F${Math.random()}`), expectedVersion: null }, []);
      let v = (await subs.load(agg.id))!;
      v = await subs.commit({ ...v, title: 'a' }, v.version, [], [], [], { flagCount: 0 });
      await raiseFlag();
      await expect(subs.commit({ ...v, title: 'b' }, v.version, [], [], [], { flagCount: 0 })).rejects.toBeInstanceOf(ConflictError);
      expect((await subs.load(agg.id))?.title).toBe('a');
      v = await subs.commit({ ...v, title: 'c' }, v.version, [], [], [], { flagCount: 1 });
      const [open] = await subs.listMisrouteFlags(agg.id);
      await subs.putFlag(agg.id, { flag: { ...open!, status: 'resolved', resolution: { kind: 'keep', reason: 'r', by: { oid: 'oid-bea', name: 'Bea' }, at: '2026-01-07T10:00:00.000Z' } }, expectedVersion: open!.version }, []);
      await subs.commit({ ...v, title: 'd' }, v.version, [], [], [], { flagCount: 1 });
      expect((await subs.load(agg.id))?.title).toBe('d');
    });

    it('a flag does not show up in load(), and listMisrouteFlags returns only that request\'s flags, oldest first', async () => {
      const a = await domainReviewRequest();
      const b = await domainReviewRequest();
      await subs.putFlag(a.id, { flag: flag('F2', { at: '2026-01-06T11:00:00.000Z' }), expectedVersion: null }, []);
      await subs.putFlag(a.id, { flag: flag('F1', { at: '2026-01-06T10:00:00.000Z' }), expectedVersion: null }, []);
      await subs.putFlag(b.id, { flag: flag('F3'), expectedVersion: null }, []);
      expect((await subs.load(a.id))?.domainReviews).toHaveLength(1);
      expect((await subs.listMisrouteFlags(a.id)).map((f) => f.id)).toEqual(['F1', 'F2']);
      expect((await subs.listMisrouteFlags(b.id)).map((f) => f.id)).toEqual(['F3']);
      expect(await subs.listMisrouteFlags(newId())).toEqual([]);
    });

    it('updating a flag needs its own version: a stale write conflicts and changes nothing; of two writers exactly one wins', async () => {
      const agg = await domainReviewRequest();
      await subs.putFlag(agg.id, { flag: flag('F1'), expectedVersion: null }, []);
      const resolved = (by: string): MisrouteFlagRecord => flag('F1', { status: 'resolved', resolution: { kind: 'keep', reason: by, by: { oid: 'oid-bea', name: by }, at: '2026-01-07T10:00:00.000Z' } });
      const results = await Promise.allSettled([
        subs.putFlag(agg.id, { flag: resolved('one'), expectedVersion: 1 }, []),
        subs.putFlag(agg.id, { flag: resolved('two'), expectedVersion: 1 }, []),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      const stored = (await subs.listMisrouteFlags(agg.id))[0];
      expect(stored).toMatchObject({ status: 'resolved', version: 2 });
    });

    it('commit can change the root and a flag in ONE transaction; a stale flag fails the whole commit', async () => {
      const agg = await domainReviewRequest();
      await subs.putFlag(agg.id, { flag: flag('F1'), expectedVersion: null }, []);
      const resolved = flag('F1', { status: 'resolved', resolution: { kind: 'remove', reason: 'Agreed.', by: { oid: 'oid-bea', name: 'Bea Lin' }, at: '2026-01-07T10:00:00.000Z' } });
      const loaded = (await subs.load(agg.id))!;
      await expect(subs.commit({ ...loaded, title: 'changed' }, 1, [], [{ flag: resolved, expectedVersion: 7 }])).rejects.toBeInstanceOf(ConflictError);
      expect((await subs.load(agg.id))?.title).toBe(loaded.title);
      const done = await subs.commit({ ...loaded, title: 'changed' }, 1, [], [{ flag: resolved, expectedVersion: 1 }]);
      expect(done.version).toBe(2);
      expect((await subs.load(agg.id))?.title).toBe('changed');
      expect((await subs.listMisrouteFlags(agg.id))[0]).toMatchObject({ status: 'resolved', version: 2 });
    });

    it('an open flag is in the BA attention list (or the assignee\'s) as a misrouteFlag; resolving removes it', async () => {
      const agg = await domainReviewRequest();
      await subs.putFlag(agg.id, { flag: flag('F1'), expectedVersion: null }, []);
      const ba = { oid: 'oid-ba', roles: ['ba'] };
      const items = (await attention.list(ba)).filter((i) => i.submissionId === agg.id);
      expect(items.map((i) => i.kind)).toContain('misrouteFlag');
      await subs.putFlag(agg.id, { flag: flag('F1', { status: 'resolved', resolution: { kind: 'keep', reason: 'ok', by: { oid: 'x', name: 'x' }, at: '2026-01-07T00:00:00.000Z' } }), expectedVersion: 1 }, []);
      expect((await attention.list(ba)).filter((i) => i.submissionId === agg.id && i.kind === 'misrouteFlag')).toEqual([]);
    });

    it('an assigned flagged request files the flag under the assignee', async () => {
      const agg = await domainReviewRequest({ assignee: { oid: 'oid-ana', name: 'Ana Shah' } });
      await subs.putFlag(agg.id, { flag: flag('F1'), expectedVersion: null }, []);
      expect((await attention.list({ oid: 'oid-ana', roles: [] })).some((i) => i.kind === 'misrouteFlag' && i.submissionId === agg.id)).toBe(true);
      expect((await attention.list({ oid: 'oid-x', roles: ['ba'] })).some((i) => i.kind === 'misrouteFlag' && i.submissionId === agg.id)).toBe(false);
    });

    it('the stage index projects the assignee oid, so a queue can say "assigned to me" without loading the request', async () => {
      const mine = makeAggregate({ stage: 'triage', assignee: { oid: 'oid-bea', name: 'Bea Lin' } });
      const free = makeAggregate({ stage: 'triage' });
      await subs.create(mine, []);
      await subs.create(free, []);
      const page = await subs.listByStage('innovation', 'triage');
      const byId = new Map(page.items.map((i) => [i.id, i]));
      expect(byId.get(mine.id)).toMatchObject({ assigneeName: 'Bea Lin', assigneeOid: 'oid-bea' });
      expect(byId.get(free.id)?.assigneeOid).toBeUndefined();
    });
  });
}
