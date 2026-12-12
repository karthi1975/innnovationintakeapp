// `AttachmentStore` over the table: metadata items beside the submission, off the root's version (ARCH ADR-13).
import { ConflictError } from '@intake/shared/ports/errors';
import type { AttachmentRecord, AttachmentStore } from '@intake/shared/ports/attachments';
import { TransactionCancelledError, type ItemTable } from '../ItemTable.ts';
import { attachmentFromItem, attachmentItem } from '../mappers/attachments.ts';
import { keys } from '../mappers/keys.ts';

export class TableAttachmentRepository implements AttachmentStore {
  constructor(private readonly table: ItemTable) {}

  async put(record: AttachmentRecord): Promise<void> {
    try {
      await this.table.transact([{ kind: 'put', item: attachmentItem(record), condition: { kind: 'notExists' } }]);
    } catch (error) {
      if (error instanceof TransactionCancelledError) throw new ConflictError('attachment');
      throw error;
    }
  }

  async get(submissionId: string, id: string): Promise<AttachmentRecord | null> {
    const item = await this.table.get(keys.attachment(submissionId, id), { consistent: true });
    return item ? attachmentFromItem(item) : null;
  }

  async listBySubmission(submissionId: string): Promise<AttachmentRecord[]> {
    const out: AttachmentRecord[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.table.query({ pk: keys.submissionPk(submissionId), sk: { beginsWith: keys.attachmentPrefix }, consistent: true, ...(cursor ? { cursor } : {}) });
      out.push(...page.items.map(attachmentFromItem));
      cursor = page.cursor;
    } while (cursor);
    return out;
  }

  async update(record: AttachmentRecord, expectedVersion: number): Promise<AttachmentRecord> {
    const next: AttachmentRecord = { ...record, version: expectedVersion + 1 };
    try {
      await this.table.transact([{ kind: 'put', item: attachmentItem(next), condition: { kind: 'versionEquals', value: expectedVersion } }]);
    } catch (error) {
      if (error instanceof TransactionCancelledError) throw new ConflictError('attachment');
      throw error;
    }
    return next;
  }

  async remove(submissionId: string, id: string): Promise<void> {
    await this.table.transact([{ kind: 'delete', key: keys.attachment(submissionId, id) }]);
  }
}
