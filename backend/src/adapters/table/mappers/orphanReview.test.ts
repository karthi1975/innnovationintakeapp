// B9: the table mapper keys an open review of a domain the stored routing does not include as `closed` and out of attention
// (separately from the review queue's own filter).
import { describe, expect, it } from 'vitest';
import type { DomainReview } from '@intake/shared/ports/models';
import { makeAggregate } from '../../../../test/helpers/aggregates.ts';
import { domainReviewItem, isRemovedReview } from './submissions.ts';

const OPENED = '2026-01-06T10:00:00.000Z';
const review = (domain: string): DomainReview => ({ domain, status: 'awaiting', openedAt: OPENED }) as DomainReview;
const routed = (...d: string[]) => ({ routing: { computedAt: OPENED, results: d.map((x) => ({ domain: x, final: true })) } });

describe('an open review whose domain is not in the stored routing', () => {
  it('is removed, is keyed as closed and is not in the attention index', () => {
    const root = makeAggregate({ stage: 'domainReview', extra: routed('security'), domainReviews: [review('security'), review('legal')] });
    expect(isRemovedReview(review('legal'), root)).toBe(true);
    const orphan = domainReviewItem(review('legal'), root);
    expect(orphan['status']).toBe('closed');
    expect(String(orphan['gsi3pk'])).toContain('closed');
    expect(orphan['gsi5pk']).toBeUndefined();
    const live = domainReviewItem(review('security'), root);
    expect(live['status']).toBe('awaiting');
    expect(String(live['gsi3pk'])).toContain('awaiting');
    expect(live['gsi5pk']).toBeDefined();
  });

  it('is not removed while there is no stored routing yet', () => {
    const root = makeAggregate({ stage: 'domainReview', domainReviews: [review('legal')] });
    expect(isRemovedReview(review('legal'), root)).toBe(false);
    expect(domainReviewItem(review('legal'), root)['status']).toBe('awaiting');
  });
});
