// `AiJobStore` over the table: job items and the per-(submission, task[, domain]) lock.
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiJob, AiJobStatus, AiJobStore, AiJobTask } from '@intake/shared/ports/ai';
import type { DomainId } from '@intake/shared/definitions/types';
import { TransactionCancelledError, type ItemTable } from '../ItemTable.ts';
import { aiJobFromItem, aiJobItem, aiKeys, aiLockItem } from '../mappers/ai.ts';

export class TableAiJobRepository implements AiJobStore {
  constructor(private readonly table: ItemTable) {}

  async createJob(job: AiJob): Promise<void> {
    try {
      await this.table.transact([{ kind: 'put', item: aiJobItem(job), condition: { kind: 'notExists' } }]);
    } catch (error) {
      if (error instanceof TransactionCancelledError) throw new ConflictError('aiJob');
      throw error;
    }
  }

  async getJob(submissionId: string, jobId: string): Promise<AiJob | null> {
    const item = await this.table.get(aiKeys.job(submissionId, jobId), { consistent: true });
    return item ? aiJobFromItem(item) : null;
  }

  async updateJob(job: AiJob, expectedStatus: AiJobStatus): Promise<void> {
    try {
      await this.table.transact([{ kind: 'put', item: aiJobItem(job), condition: { kind: 'attrEquals', attribute: 'status', value: expectedStatus } }]);
    } catch (error) {
      if (error instanceof TransactionCancelledError) throw new ConflictError('aiJob');
      throw error;
    }
  }

  async acquireLock(submissionId: string, task: AiJobTask, domain: DomainId | undefined, ttlSeconds: number, nowEpochSeconds: number, owner: string): Promise<boolean> {
    try {
      await this.table.transact([
        { kind: 'put', item: aiLockItem(submissionId, task, domain, nowEpochSeconds + ttlSeconds, owner), condition: { kind: 'notExistsOrExpired', nowEpochSeconds } },
      ]);
      return true;
    } catch (error) {
      if (error instanceof TransactionCancelledError) return false;
      throw error;
    }
  }

  async releaseLock(submissionId: string, task: AiJobTask, domain: DomainId | undefined, owner: string): Promise<void> {
    try {
      await this.table.transact([{ kind: 'delete', key: aiKeys.lock(submissionId, task, domain), condition: { kind: 'attrEquals', attribute: 'owner', value: owner } }]);
    } catch (error) {
      // Not ours any more (expired and taken by another job) or already gone: nothing to release.
      if (error instanceof TransactionCancelledError) return;
      throw error;
    }
  }

  async lockOwner(submissionId: string, task: AiJobTask, domain: DomainId | undefined, nowEpochSeconds: number): Promise<string | null> {
    const item = await this.table.get(aiKeys.lock(submissionId, task, domain), { consistent: true });
    if (!item) return null;
    const ttl = item['ttl'];
    const owner = item['owner'];
    // Held while the stored expiry is after now: the exact opposite of `notExistsOrExpired`.
    return typeof ttl === 'number' && ttl > nowEpochSeconds && typeof owner === 'string' ? owner : null;
  }
}
