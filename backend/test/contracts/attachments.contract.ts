// Contract for the attachment metadata store (T25), run on `MemoryItemTable` and on DynamoDB Local.
import { afterEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { keys } from '../../src/adapters/table/mappers/keys.ts';
import { TableAttachmentRepository } from '../../src/adapters/table/repositories/TableAttachmentRepository.ts';

const rec = (id: string, over: Partial<AttachmentRecord> = {}): AttachmentRecord => ({
  id,
  submissionId: 'SUB0000000000000000000001',
  blobKey: `attachments/SUB0000000000000000000001/${id}`,
  displayName: 'synthetic.pdf',
  contentType: 'application/pdf',
  size: 12,
  status: 'uploading',
  uploadedBy: 'oid-sam',
  uploadedAt: '2026-01-05T09:00:00.000Z',
  ttl: 1_900_000_000,
  version: 1,
  ...over,
});

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected a rejection');
}

export function runAttachmentContract(name: string, make: () => Promise<{ table: ItemTable; dispose: () => Promise<void> }>): void {
  describe(`Attachment store: ${name}`, () => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    async function store() {
      const env = await make();
      dispose = env.dispose;
      return { table: env.table, repo: new TableAttachmentRepository(env.table) };
    }

    it('puts a record once; the same id again is a ConflictError', async () => {
      const { repo } = await store();
      await repo.put(rec('A1'));
      expect(await rejection(repo.put(rec('A1')))).toBeInstanceOf(ConflictError);
      expect(await repo.get('SUB0000000000000000000001', 'A1')).toMatchObject({ id: 'A1', status: 'uploading', version: 1, ttl: 1_900_000_000 });
      expect(await repo.get('SUB0000000000000000000001', 'MISSING')).toBeNull();
    });

    it('lists a request\'s files in id order and never another request\'s', async () => {
      const { repo } = await store();
      await repo.put(rec('B2'));
      await repo.put(rec('B1'));
      await repo.put(rec('B3', { submissionId: 'SUB0000000000000000000002', blobKey: 'attachments/SUB0000000000000000000002/B3' }));
      expect((await repo.listBySubmission('SUB0000000000000000000001')).map((r) => r.id)).toEqual(['B1', 'B2']);
    });

    it('updates only from the version it read, bumps the version, and drops the ttl once the file is no longer uploading', async () => {
      const { repo, table } = await store();
      await repo.put(rec('C1'));
      const { ttl: _t, ...rest } = rec('C1');
      void _t;
      const saved = await repo.update({ ...rest, status: 'notScanned' }, 1);
      expect(saved.version).toBe(2);
      const item = await table.get(keys.attachment('SUB0000000000000000000001', 'C1'), { consistent: true });
      expect(item).toMatchObject({ status: 'notScanned', version: 2 });
      expect(item).not.toHaveProperty('ttl');
      expect(await rejection(repo.update({ ...rest, status: 'clean' }, 1))).toBeInstanceOf(ConflictError);
      expect(await rejection(repo.update({ ...rest, id: 'GONE', status: 'clean' }, 1))).toBeInstanceOf(ConflictError);
    });

    it('keeps the kind tag, removes a record, and removing twice is harmless', async () => {
      const { repo } = await store();
      await repo.put(rec('D1', { status: 'notScanned', documentKindId: 'hecvat' }));
      expect((await repo.get('SUB0000000000000000000001', 'D1'))!.documentKindId).toBe('hecvat');
      await repo.remove('SUB0000000000000000000001', 'D1');
      await repo.remove('SUB0000000000000000000001', 'D1');
      expect(await repo.get('SUB0000000000000000000001', 'D1')).toBeNull();
    });
  });
}
