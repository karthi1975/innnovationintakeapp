// Contract for the domain review writes (T21): a review is its own item with its own version, a write to it does not
// touch the root version, and a removed domain leaves the awaiting queue. Runs on the in-memory table and DynamoDB Local.
import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiSuggestion } from '@intake/shared/ports/ai';
import type { DomainReview, SubmissionAggregate } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { TableAttentionReader } from '../../src/adapters/table/repositories/TableAttentionReader.ts';
import { TableDefinitionRepository } from '../../src/adapters/table/repositories/TableDefinitionRepository.ts';
import { TableSuggestionRepository } from '../../src/adapters/table/repositories/TableSuggestionRepository.ts';
import { TableSubmissionRepository } from '../../src/adapters/table/repositories/TableSubmissionRepository.ts';
import { suggestionId } from '../../src/ai/suggestionIds.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { makeAggregate, makeEvent } from '../helpers/aggregates.ts';
import { SequenceIds, SteppedClock } from '../helpers/fakes.ts';

interface Env {
  table: ItemTable;
  dispose: () => Promise<void>;
}

const OPENED = '2026-01-06T10:00:00.000Z';
const review = (domain: string, extra: Record<string, unknown> = {}): DomainReview => ({ domain, status: 'awaiting', openedAt: OPENED, ...extra }) as DomainReview;
const routing = (...domains: string[]) => ({ routing: { computedAt: OPENED, results: domains.map((d) => ({ domain: d, final: true })) } });

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected a rejection');
}

export function runDomainReviewContract(name: string, make: () => Promise<Env>): void {
  describe(`Domain review contract: ${name}`, () => {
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

    async function inReview(over: Partial<SubmissionAggregate> = {}): Promise<SubmissionAggregate> {
      const a = makeAggregate({ stage: 'domainReview', extra: routing('security', 'legal'), domainReviews: [review('security'), review('legal')], ...over });
      await subs.create(a, []);
      return (await subs.load(a.id))!;
    }

    it('starts every review at version 0, and a write bumps that review only, not the root', async () => {
      const a = await inReview();
      expect(a.domainReviews.map((r) => r.version)).toEqual([0, 0]);
      const security = a.domainReviews.find((r) => r.domain === 'security')!;
      const saved = await subs.putDomainReview(a, { review: { ...security, status: 'signedOff', signedOffBy: 'Dana' }, expectedVersion: 0 }, [makeEvent(a, { action: 'signOff', domain: 'security' })]);
      expect(saved.version).toBe(1);
      const after = (await subs.load(a.id))!;
      expect(after.version).toBe(a.version);
      expect(after.domainReviews.find((r) => r.domain === 'security')).toMatchObject({ status: 'signedOff', signedOffBy: 'Dana', version: 1 });
      expect(after.domainReviews.find((r) => r.domain === 'legal')).toMatchObject({ status: 'awaiting', version: 0 });
      expect((await subs.history(a.id, { staff: true })).items.map((e) => e.action)).toEqual(['signOff']);
      // The queue keys moved with the status.
      expect((await subs.listByDomain('innovation', 'security', 'awaiting')).items.map((s) => s.id)).not.toContain(a.id);
      expect((await subs.listByDomain('innovation', 'security', 'signedOff')).items.map((s) => s.id)).toContain(a.id);
    });

    it('two reviews of different domains are written at once without conflict; two writes to one review give one success', async () => {
      const a = await inReview();
      const sec = a.domainReviews.find((r) => r.domain === 'security')!;
      const leg = a.domainReviews.find((r) => r.domain === 'legal')!;
      const results = await Promise.allSettled([
        subs.putDomainReview(a, { review: { ...sec, status: 'signedOff' }, expectedVersion: 0 }, []),
        subs.putDomainReview(a, { review: { ...leg, status: 'signedOff' }, expectedVersion: 0 }, []),
      ]);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);

      const b = await inReview();
      const sameDomain = await Promise.allSettled([
        subs.putDomainReview(b, { review: { ...b.domainReviews[0]!, status: 'signedOff', comment: 'one' }, expectedVersion: 0 }, [makeEvent(b, { action: 'signOff' })]),
        subs.putDomainReview(b, { review: { ...b.domainReviews[0]!, status: 'signedOff', comment: 'two' }, expectedVersion: 0 }, [makeEvent(b, { action: 'signOff' })]),
      ]);
      expect(sameDomain.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      const loser = sameDomain.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(loser.reason).toBeInstanceOf(ConflictError);
      expect((loser.reason as ConflictError).currentVersion).toBe(1);
      expect((await subs.history(b.id, { staff: true })).items).toHaveLength(1);
    });

    it('refuses a review write when the root moved on in the meantime, and a root write that would undo a review change', async () => {
      const a = await inReview();
      await subs.commit({ ...a, stage: 'governance', stageEnteredAt: '2026-01-09T09:00:00.000Z' }, a.version, []);
      const stale = await rejection(subs.putDomainReview(a, { review: { ...a.domainReviews[0]!, status: 'signedOff' }, expectedVersion: 0 }, []));
      expect(stale).toBeInstanceOf(ConflictError);
      expect((await subs.load(a.id))!.domainReviews[0]!.status).toBe('awaiting');

      const b = await inReview();
      await subs.putDomainReview(b, { review: { ...b.domainReviews[0]!, status: 'signedOff' }, expectedVersion: 0 }, []);
      // `b` still holds the review as it was before the sign-off: rewriting it with the root must fail, not undo it.
      const undo = await rejection(subs.commit({ ...b, title: 'edited' }, b.version, []));
      expect(undo).toBeInstanceOf(ConflictError);
      const fresh = (await subs.load(b.id))!;
      expect(fresh.domainReviews[0]).toMatchObject({ status: 'signedOff', version: 1 });
      expect((await subs.commit({ ...fresh, title: 'edited' }, fresh.version, [])).title).toBe('edited');
    });

    it('a review that left the routing closes out of the awaiting queue and the attention list; a closed but routed one stays under its status', async () => {
      const a = await inReview({ extra: routing('security', 'legal') });
      expect((await attention.list({ oid: 'r', roles: ['domain:legal'] })).some((i) => i.submissionId === a.id)).toBe(true);
      const closed = { ...a, extra: routing('security'), domainReviews: a.domainReviews.map((r) => (r.domain === 'legal' ? ({ ...r, closedAt: '2026-01-07T09:00:00.000Z' } as DomainReview) : r)) };
      await subs.commit(closed, a.version, []);
      expect((await subs.listByDomain('innovation', 'legal', 'awaiting')).items.map((s) => s.id)).not.toContain(a.id);
      expect(await subs.countByDomain('innovation', 'legal', 'awaiting')).toBe(0);
      expect((await subs.listByDomain('innovation', 'legal', 'closed' as never)).items.map((s) => s.id)).toContain(a.id);
      expect((await attention.list({ oid: 'r', roles: ['domain:legal'] })).some((i) => i.submissionId === a.id)).toBe(false);
      // Security is still routed and open.
      expect(await subs.countByDomain('innovation', 'security', 'awaiting')).toBe(1);

      const b = await inReview({ extra: routing('security', 'legal') });
      const decided = (await subs.load(b.id))!;
      await subs.commit({ ...decided, stage: 'decided', domainReviews: decided.domainReviews.map((r) => ({ ...r, status: 'signedOff' as const, closedAt: '2026-01-09T09:00:00.000Z' }) as DomainReview) }, decided.version, []);
      expect(await subs.countByDomain('innovation', 'security', 'signedOff')).toBe(1);
      expect(await subs.countByDomain('innovation', 'security', 'awaiting')).toBe(1);
    });

    it('countByDomain equals the reviews reachable by paging the same status', async () => {
      for (let i = 0; i < 5; i += 1) await inReview({ stageEnteredAt: `2026-01-0${i + 1}T09:00:00.000Z`, domainReviews: [review('security', { openedAt: `2026-01-0${i + 1}T10:00:00.000Z` })], extra: routing('security') });
      let seen = 0;
      let cursor: string | undefined;
      do {
        const page = await subs.listByDomain('innovation', 'security', 'awaiting', { limit: 2, ...(cursor ? { cursor } : {}) });
        seen += page.items.length;
        cursor = page.cursor;
      } while (cursor);
      expect(seen).toBe(5);
      expect(await subs.countByDomain('innovation', 'security', 'awaiting')).toBe(5);
    });

    it('R12: a review and the decision on a suggestion are one write, only while the suggestion is still pending', async () => {
      const a = await inReview();
      const suggestions = new TableSuggestionRepository(env.table);
      const draft: AiSuggestion = { id: suggestionId('J1', 1), submissionId: a.id, jobId: 'J1', task: 'domainScore', payload: { domain: 'security' }, verified: true };
      await suggestions.putMany([draft]);
      const decided = (outcome: 'accepted' | 'rejected'): AiSuggestion => ({ ...draft, decision: { by: 'oid-r', at: OPENED, accepted: outcome === 'accepted', outcome } });
      const sec = a.domainReviews.find((r) => r.domain === 'security')!;

      // someone rejected the draft first: the confirmation fails and the review is untouched
      await suggestions.decide(a.id, draft.id, decided('rejected').decision!);
      const failed = await rejection(subs.putDomainReview(a, { review: { ...sec, status: 'signedOff' }, expectedVersion: 0 }, [], [decided('accepted')]));
      expect(failed).toBeInstanceOf(ConflictError);
      expect((await subs.load(a.id))!.domainReviews.find((r) => r.domain === 'security')).toMatchObject({ status: 'awaiting', version: 0 });
      expect((await suggestions.list(a.id))[0]!.decision).toMatchObject({ outcome: 'rejected' });

      // a pending one is decided in the same write
      const b = await inReview();
      const draft2: AiSuggestion = { ...draft, id: suggestionId('J2', 1), jobId: 'J2', submissionId: b.id };
      await suggestions.putMany([draft2]);
      await subs.putDomainReview(b, { review: { ...b.domainReviews[0]!, status: 'signedOff' }, expectedVersion: 0 }, [], [{ ...draft2, decision: { by: 'oid-r', at: OPENED, accepted: true, outcome: 'accepted' } }]);
      expect((await subs.load(b.id))!.domainReviews[0]).toMatchObject({ status: 'signedOff', version: 1 });
      expect((await suggestions.list(b.id))[0]!.decision).toMatchObject({ outcome: 'accepted' });
    });
  });
}
