// The draft began anew while somebody's page was open: its data was loaded again (the numbers start over), or a colleague discarded it.
// An edit made on the draft before that is refused once, with words, and is never put over what is there now. The same rules on the memory
// table and on DynamoDB Local (skipped unless DYNAMODB_LOCAL_ENDPOINT is set).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { keys } from '../../src/adapters/table/mappers/keys.ts';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { makeAdminWorld, ok, type AdminWorld } from './world.ts';

const params = { typeId: 'innovation' };
const help = (text: string, id = 'basics.title'): DefinitionEdit => ({ op: 'update', collection: 'question', id, set: { help: text } });

const engines: [string, boolean, () => Promise<{ table: ItemTable; dispose: () => Promise<void> }>][] = [
  ['the memory table', true, async () => ({ table: new MemoryItemTable(), dispose: async () => undefined })],
  ['DynamoDB Local', DYNAMO_ENDPOINT !== undefined && DYNAMO_ENDPOINT !== '', freshDynamoTable],
];

describe.each(engines)('a draft that began anew, on %s', (name, runs, make) => {
  describe.skipIf(!runs)('', () => {
    if (name === 'DynamoDB Local') guardToDynamoLocal();
    let w: AdminWorld;
    let table: ItemTable;
    let dispose: () => Promise<void>;
    beforeEach(async () => {
      ({ table, dispose } = await make());
      w = await makeAdminWorld(table);
      ok(await w.call('admin.draft.open', 'ada', { params }), 201);
    });
    afterEach(async () => dispose());

    const draft = async () => (await w.call('admin.draft.get', 'ada', { params })).body.draft;
    /** `draftId` as a page of today sends it; left out, as an older page does. */
    const edit = (who: string, baseRevision: number, e: DefinitionEdit, draftId?: string | null) =>
      w.call('admin.draft.edit', who, { params, body: { baseRevision, edit: e, ...(draftId !== undefined ? { draftId } : {}) } });
    const helpNow = async () => (await draft()).definition.questions.find((q: { id: string }) => q.id === 'basics.title').help;
    /** The sample data is loaded again: the draft is gone, and the next one starts at 1. */
    const loadAgain = async () => {
      await table.transact([{ kind: 'delete', key: keys.draft('innovation') }]);
      ok(await w.call('admin.draft.open', 'ada2', { params }), 201);
    };
    /** A draft stored before drafts said how they began. */
    const makeOld = async () => {
      const stored = (await table.get(keys.draft('innovation'), { consistent: true }))!;
      const old = Object.fromEntries(Object.entries(stored).filter(([name]) => name !== 'start'));
      await table.transact([{ kind: 'put', item: old as typeof stored, condition: { kind: 'versionEquals', attribute: 'revision', value: Number(stored['revision']) } }]);
    };

    it('the draft says how it began: opened, then discarded; edits and a publish leave that alone', async () => {
      const first = await draft();
      expect(first.start).toMatchObject({ reason: 'opened', by: 'Ada Park', id: expect.any(String), at: expect.any(String) });
      const edited = ok(await edit('ada', first.revision, help('Why we ask: one.'), first.start.id)).body.draft;
      expect(edited.start).toEqual(first.start);
      const published = ok(await w.call('admin.draft.publish', 'ada', { params, body: { baseRevision: edited.revision, draftId: first.start.id, acknowledgeWarnings: true } })).body
        .draft;
      expect(published.start).toEqual(first.start);
      const discarded = ok(await w.call('admin.draft.discard', 'ada2', { params })).body.draft;
      expect(discarded.start).toMatchObject({ reason: 'discarded', by: 'Ari Admin' });
      expect(discarded.start.id).not.toBe(first.start.id);
    });

    it('loaded again: a number the draft never had is refused, also from an older page', async () => {
      let rev = (await draft()).revision;
      const id = (await draft()).start.id;
      for (const words of ['one', 'two', 'three']) rev = ok(await edit('ada', rev, help(`Why we ask: ${words}.`))).body.draft.revision;
      await loadAgain();
      ok(await edit('ada2', 1, help('Why we ask: theirs.')));
      const older = await edit('ada', rev, help('Why we ask: mine.'));
      expect([older.status, older.body.error.entity, older.body.error.currentVersion]).toEqual([409, 'question:basics.title', 2]);
      expect(older.body.error.message).toMatch(/loaded again/);
      const today = await edit('ada', rev, help('Why we ask: mine.'), id);
      expect([today.status, today.body.error.entity, today.body.error.currentVersion]).toEqual([409, 'draft', 2]);
      expect(await helpNow()).toBe('Why we ask: theirs.');
    });

    it('loaded again and caught up in number: the edit is refused by the draft it was made on, and goes in once the new one is known', async () => {
      const mine = await draft();
      await loadAgain();
      let rev = 1;
      for (const words of ['one', 'two']) rev = ok(await edit('ada2', rev, help(`Why we ask: ${words}.`, 'strat.problem'))).body.draft.revision;
      expect((await edit('ada', mine.revision, help('Why we ask: mine.'), mine.start.id)).body.error).toMatchObject({ code: 'CONFLICT', entity: 'draft' });
      expect((await w.call('admin.draft.publish', 'ada', { params, body: { baseRevision: rev, draftId: mine.start.id, acknowledgeWarnings: true } })).status).toBe(409);
      const now = await draft();
      ok(await edit('ada', now.revision, help('Why we ask: mine.'), now.start.id));
    });

    it('a colleague discarded it: refused once and named; an older page goes on as before', async () => {
      const mine = await draft();
      ok(await w.call('admin.draft.discard', 'ada2', { params }));
      const refused = await edit('ada', mine.revision, help('Why we ask: mine.'), mine.start.id);
      expect([refused.status, refused.body.error.entity]).toEqual([409, 'draft']);
      expect(refused.body.error.message).toMatch(/^Ari Admin discarded the draft/);
      const now = await draft();
      ok(await edit('ada', now.revision, help('Why we ask: mine.'), now.start.id));
      ok(await edit('ada', mine.revision, help('Why we ask: older page.', 'strat.problem')));
    });

    it('my own discard, in another window, is no news', async () => {
      const mine = await draft();
      ok(await w.call('admin.draft.discard', 'ada', { params }));
      ok(await edit('ada', mine.revision, help('Why we ask: mine.'), mine.start.id));
    });

    it('a draft stored without a beginning works as before, and its discard is news', async () => {
      await makeOld();
      const old = await draft();
      expect(old.start).toBeNull();
      const rev = ok(await edit('ada', old.revision, help('Why we ask: mine.'), null)).body.draft.revision;
      ok(await edit('ada', rev, help('Why we ask: mine again.')));
      ok(await w.call('admin.draft.discard', 'ada2', { params }));
      expect((await edit('ada', rev + 1, help('Why we ask: late.'), null)).body.error).toMatchObject({ entity: 'draft' });
    });

    it('two publish at the same moment: one version, and the other is told the number the draft has now', async () => {
      const rev = ok(await edit('ada', (await draft()).revision, help('Why we ask: one.'))).body.draft.revision;
      const body = { baseRevision: rev, acknowledgeWarnings: true };
      const store = w.rt.deps.definitionStore;
      const real = store.publish.bind(store);
      let first = true;
      store.publish = async (...args) => {
        if (first) {
          first = false;
          ok(await w.call('admin.draft.publish', 'ada2', { params, body }));
        }
        return real(...args);
      };
      const late = await w.call('admin.draft.publish', 'ada', { params, body });
      expect([late.status, late.body.error.code, late.body.error.currentVersion]).toEqual([409, 'CONFLICT', rev + 1]);
      expect(await w.rt.deps.definitions.listVersions('innovation')).toEqual([2, 1]);
    });

    it('only an administrator is told anything of it', async () => {
      const refused = await edit('sam', 999, help('Why we ask: mine.'), 'other');
      expect(refused.status).toBe(403);
      expect(JSON.stringify(refused.body)).not.toMatch(/loaded again|discarded/);
    });
  });
});
