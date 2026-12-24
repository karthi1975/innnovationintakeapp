// Contract suite for the AI job store (with its lock) and the suggestion store. Runs on MemoryItemTable and on DynamoDB Local.
import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiJob, AiSuggestion } from '@intake/shared/ports/index';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { TableAiJobRepository } from '../../src/adapters/table/repositories/TableAiJobRepository.ts';
import { TableSuggestionRepository } from '../../src/adapters/table/repositories/TableSuggestionRepository.ts';
import { suggestionId } from '../../src/adapters/table/mappers/ai.ts';

interface Env {
  table: ItemTable;
  dispose: () => Promise<void>;
}

const SUB = 'SUBAI000000000000000000001';
const job = (id: string, over: Partial<AiJob> = {}): AiJob => ({ id, submissionId: SUB, task: 'prefill', status: 'queued', requestedBy: 'oid-sam', createdAt: '2026-01-05T09:00:00.000Z', ...over });
const sug = (jobId: string, n: number, over: Partial<AiSuggestion> = {}): AiSuggestion => ({
  id: suggestionId(jobId, n),
  submissionId: SUB,
  jobId,
  task: 'prefill',
  payload: { questionId: 'basics.title', value: 'T', quote: 'quote' },
  verified: true,
  ...over,
});

export function runAiRepositoryContract(name: string, make: () => Promise<Env>): void {
  describe(`AI repositories on ${name}`, () => {
    let env: Env;
    let jobs: TableAiJobRepository;
    let suggestions: TableSuggestionRepository;
    beforeEach(async () => {
      env = await make();
      jobs = new TableAiJobRepository(env.table);
      suggestions = new TableSuggestionRepository(env.table);
      return () => env.dispose();
    });

    it('creates, reads and replaces a job; a second create of the same id conflicts', async () => {
      await jobs.createJob(job('J1'));
      expect(await jobs.getJob(SUB, 'J1')).toMatchObject({ id: 'J1', status: 'queued', task: 'prefill' });
      await expect(jobs.createJob(job('J1'))).rejects.toBeInstanceOf(ConflictError);
      await jobs.updateJob(job('J1', { status: 'succeeded', finishedAt: '2026-01-05T09:01:00.000Z', model: 'm', tokensIn: 5, dropped: 1 }), 'queued');
      expect(await jobs.getJob(SUB, 'J1')).toEqual(job('J1', { status: 'succeeded', finishedAt: '2026-01-05T09:01:00.000Z', model: 'm', tokensIn: 5, dropped: 1 }));
      expect(await jobs.getJob(SUB, 'NOPE')).toBeNull();
      expect(await jobs.getJob('OTHER', 'J1')).toBeNull();
    });

    it('lists the jobs of one request, and only of that request (F3)', async () => {
      await jobs.createJob(job('J1'));
      await jobs.createJob(job('J2', { status: 'running', startedAt: '2026-01-05T09:00:05.000Z' }));
      await jobs.createJob({ ...job('J3'), submissionId: 'OTHERSUB' });
      expect((await jobs.listJobs(SUB)).map((j) => j.id)).toEqual(['J1', 'J2']);
      expect((await jobs.listJobs(SUB)).find((j) => j.id === 'J2')?.startedAt).toBe('2026-01-05T09:00:05.000Z');
      expect(await jobs.listJobs('NONE')).toEqual([]);
    });

    it('retractJob takes back the pending suggestions of one job only, leaving decided ones and other jobs (F3)', async () => {
      await suggestions.putMany([sug('J1', 1), sug('J1', 2), sug('J2', 1)]);
      await suggestions.decide(SUB, suggestionId('J1', 2), { by: 'oid-sam', at: '2026-01-05T10:00:00.000Z', accepted: false, outcome: 'rejected' });
      expect(await suggestions.retractJob(SUB, 'J1')).toBe(1);
      const byId = new Map((await suggestions.list(SUB)).map((x) => [x.id, x]));
      expect(byId.get(suggestionId('J1', 1))?.supersededByJobId).toBe('J1');
      expect(byId.get(suggestionId('J1', 2))?.supersededByJobId).toBeUndefined();
      expect(byId.get(suggestionId('J2', 1))?.supersededByJobId).toBeUndefined();
      expect(await suggestions.retractJob(SUB, 'J1')).toBe(0);
    });

    it('keeps the input text on the job only while it is held there', async () => {
      await jobs.createJob(job('J2', { inputText: 'my idea' }));
      expect((await jobs.getJob(SUB, 'J2'))?.inputText).toBe('my idea');
      const { inputText: _t, ...without } = job('J2', { status: 'failed' });
      void _t;
      await jobs.updateJob(without, 'queued');
      expect((await jobs.getJob(SUB, 'J2'))?.inputText).toBeUndefined();
    });

    it('lock: the second caller is refused while held, allowed after release or expiry, per task and domain', async () => {
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1000, 'A')).toBe(true);
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1100, 'A')).toBe(false);
      expect(await jobs.acquireLock(SUB, 'routingFacts', undefined, 600, 1100, 'A')).toBe(true);
      expect(await jobs.acquireLock(SUB, 'domainScore', 'security', 600, 1100, 'A')).toBe(true);
      expect(await jobs.acquireLock(SUB, 'domainScore', 'legal', 600, 1100, 'A')).toBe(true);
      expect(await jobs.acquireLock(SUB, 'domainScore', 'legal', 600, 1200, 'A')).toBe(false);
      await jobs.releaseLock(SUB, 'prefill', undefined, 'A');
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1300, 'A')).toBe(true);
      // expiry is decided by comparing the stored time, not by the table deleting the item
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1300 + 599, 'A')).toBe(false);
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1300 + 600, 'A')).toBe(true);
      await jobs.releaseLock('NOT-HELD', 'prefill', undefined, 'A');
    });

    it('updateJob is conditional on the stored status: a late worker cannot overwrite a newer state (M4)', async () => {
      await jobs.createJob(job('J5'));
      await jobs.updateJob(job('J5', { status: 'running' }), 'queued');
      // a second delivery of the same message tries queued -> running again
      await expect(jobs.updateJob(job('J5', { status: 'running' }), 'queued')).rejects.toBeInstanceOf(ConflictError);
      await jobs.updateJob(job('J5', { status: 'succeeded', model: 'm' }), 'running');
      // a late worker that thinks it is still running must not turn a finished job into a failed one
      await expect(jobs.updateJob(job('J5', { status: 'failed', errorCode: 'timeout' }), 'running')).rejects.toBeInstanceOf(ConflictError);
      expect(await jobs.getJob(SUB, 'J5')).toMatchObject({ status: 'succeeded', model: 'm' });
      await expect(jobs.updateJob(job('NOJOB', { status: 'running' }), 'queued')).rejects.toBeInstanceOf(ConflictError);
    });

    it('releaseLock only releases the lock its owner holds: a worker whose lock expired cannot free another job\'s lock (M4)', async () => {
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1000, 'A')).toBe(true);
      // A ran past the TTL; B took the lock
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1700, 'B')).toBe(true);
      await jobs.releaseLock(SUB, 'prefill', undefined, 'A');
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1800, 'C')).toBe(false);
      await jobs.releaseLock(SUB, 'prefill', undefined, 'B');
      expect(await jobs.acquireLock(SUB, 'prefill', undefined, 600, 1800, 'C')).toBe(true);
    });

    it('lockOwner names the job that holds an unexpired lock, and nobody once it is released or expired', async () => {
      expect(await jobs.lockOwner(SUB, 'routingAdds', undefined, 1000)).toBeNull();
      expect(await jobs.acquireLock(SUB, 'routingAdds', undefined, 600, 1000, 'J-A')).toBe(true);
      expect(await jobs.lockOwner(SUB, 'routingAdds', undefined, 1100)).toBe('J-A');
      expect(await jobs.lockOwner(SUB, 'routingAdds', undefined, 1000 + 599)).toBe('J-A');
      // the same rule as acquireLock: expired at the stored time, whether or not the table has deleted the item
      expect(await jobs.lockOwner(SUB, 'routingAdds', undefined, 1000 + 600)).toBeNull();
      // another task or domain is another lock
      expect(await jobs.lockOwner(SUB, 'prefill', undefined, 1100)).toBeNull();
      expect(await jobs.acquireLock(SUB, 'domainScore', 'legal', 600, 1000, 'J-B')).toBe(true);
      expect(await jobs.lockOwner(SUB, 'domainScore', 'legal', 1100)).toBe('J-B');
      expect(await jobs.lockOwner(SUB, 'domainScore', 'security', 1100)).toBeNull();
      await jobs.releaseLock(SUB, 'routingAdds', undefined, 'J-A');
      expect(await jobs.lockOwner(SUB, 'routingAdds', undefined, 1100)).toBeNull();
      // a lock another job took after expiry names the new owner
      expect(await jobs.acquireLock(SUB, 'routingAdds', undefined, 600, 2000, 'J-C')).toBe(true);
      expect(await jobs.lockOwner(SUB, 'routingAdds', undefined, 2100)).toBe('J-C');
    });

    it('lock: of concurrent callers exactly one wins', async () => {
      const results = await Promise.all(Array.from({ length: 6 }, () => jobs.acquireLock(SUB, 'prefill', undefined, 600, 5000, 'A')));
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('stores suggestions idempotently and lists them in creation order, per submission', async () => {
      await suggestions.putMany([sug('J1', 2), sug('J1', 1), sug('J2', 1)]);
      await suggestions.putMany([sug('J1', 1)]);
      await suggestions.putMany([{ ...sug('OTHER', 1), submissionId: 'SUBOTHER' }]);
      expect((await suggestions.list(SUB)).map((s) => s.id)).toEqual([suggestionId('J1', 1), suggestionId('J1', 2), suggestionId('J2', 1)]);
      expect((await suggestions.list('EMPTY')).length).toBe(0);
    });

    it('decides once; a second decision conflicts; the decision is returned and stored', async () => {
      await suggestions.putMany([sug('J1', 1)]);
      const id = suggestionId('J1', 1);
      const decided = await suggestions.decide(SUB, id, { by: 'oid-sam', at: '2026-01-05T10:00:00.000Z', accepted: true, outcome: 'edited', editedValue: 'mine' });
      expect(decided.decision).toEqual({ by: 'oid-sam', at: '2026-01-05T10:00:00.000Z', accepted: true, outcome: 'edited', editedValue: 'mine' });
      expect((await suggestions.list(SUB))[0]?.decision?.outcome).toBe('edited');
      await expect(suggestions.decide(SUB, id, { by: 'x', at: 'y', accepted: false })).rejects.toBeInstanceOf(ConflictError);
      await expect(suggestions.decide(SUB, suggestionId('J1', 9), { by: 'x', at: 'y', accepted: false })).rejects.toBeInstanceOf(ConflictError);
    });

    it('supersedes pending suggestions of the task from older jobs, leaving decided ones and the new job alone', async () => {
      await suggestions.putMany([sug('J1', 1), sug('J1', 2), sug('J2', 1), sug('J3', 1, { task: 'routingFacts' })]);
      await suggestions.decide(SUB, suggestionId('J1', 2), { by: 'oid-sam', at: '2026-01-05T10:00:00.000Z', accepted: false, outcome: 'rejected' });
      expect(await suggestions.supersedePending(SUB, 'prefill', 'J2')).toBe(1);
      const byId = new Map((await suggestions.list(SUB)).map((s) => [s.id, s]));
      expect(byId.get(suggestionId('J1', 1))?.supersededByJobId).toBe('J2');
      expect(byId.get(suggestionId('J1', 2))?.supersededByJobId).toBeUndefined();
      expect(byId.get(suggestionId('J2', 1))?.supersededByJobId).toBeUndefined();
      expect(byId.get(suggestionId('J3', 1))?.supersededByJobId).toBeUndefined();
      await expect(suggestions.decide(SUB, suggestionId('J1', 1), { by: 'x', at: 'y', accepted: true })).rejects.toBeInstanceOf(ConflictError);
    });

    it('with a requirement id, supersedes only the pending suggestions of that requirement', async () => {
      const door = (jobId: string, requirementId: string) => sug(jobId, 1, { task: 'doorDraft', payload: { questionId: 'door.a', value: 'T', quote: 'quote', requirementId } });
      await suggestions.putMany([door('D1', 'security.irq'), door('D2', 'data.edwIntake'), door('D3', 'security.irq')]);
      expect(await suggestions.supersedePending(SUB, 'doorDraft', 'D3', 'security.irq')).toBe(1);
      const byId = new Map((await suggestions.list(SUB)).map((s) => [s.jobId, s]));
      expect(byId.get('D1')?.supersededByJobId).toBe('D3');
      expect(byId.get('D2')?.supersededByJobId).toBeUndefined();
      expect(byId.get('D3')?.supersededByJobId).toBeUndefined();
    });

    it('with a domain, supersedes only the pending suggestions of that domain (a score belongs to one domain)', async () => {
      const score = (jobId: string, domain: string) => sug(jobId, 1, { task: 'domainScore', payload: { domain, rubricId: 'r', sample: true, score: 3, rationale: 'x', criteria: [], unratedCriterionIds: [] } });
      await suggestions.putMany([score('S1', 'security'), score('S2', 'ai'), score('S3', 'security')]);
      expect(await suggestions.supersedePending(SUB, 'domainScore', 'S3', 'security')).toBe(1);
      const byId = new Map((await suggestions.list(SUB)).map((s) => [s.jobId, s]));
      expect(byId.get('S1')?.supersededByJobId).toBe('S3');
      expect(byId.get('S2')?.supersededByJobId).toBeUndefined();
      expect(byId.get('S3')?.supersededByJobId).toBeUndefined();
      // Without a scope every pending suggestion of the task from an older job goes.
      expect(await suggestions.supersedePending(SUB, 'domainScore', 'S4')).toBe(2);
    });
  });
}
