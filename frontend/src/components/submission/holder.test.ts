import { describe, expect, it } from 'vitest';
import { holderOf, namedHolder } from './holder.ts';

const review = (status: 'awaiting' | 'signedOff' | 'needsReReview') => ({ domain: 'data', label: 'Data', status });

describe('holderOf: one rule for who has it now', () => {
  it('says You for a draft and for a request waiting on the person', () => {
    expect(holderOf({ domainReviews: [] }, true)).toBe('You');
    expect(holderOf({ domainReviews: [review('awaiting')], infoRequest: {} }, false)).toBe('You');
  });
  it('says the named person, even while IT domains work', () => {
    expect(holderOf({ assignee: { name: 'Bea Lin' }, domainReviews: [review('awaiting')] }, false)).toBe('Bea Lin');
  });
  it('says The IT domains while any review is open, from the routing state and not from a type or a stage id', () => {
    expect(holderOf({ domainReviews: [review('signedOff'), review('awaiting')] }, false)).toBe('The IT domains');
    expect(holderOf({ domainReviews: [review('needsReReview')] }, false)).toBe('The IT domains');
  });
  it('says The intake team once the request went back to the intake coordinator, even with reviews still open', () => {
    expect(holderOf({ domainReviews: [review('awaiting')], stage: { id: 'triage' } }, false)).toBe('The intake team');
  });
  it('says The intake team when nobody else has it, including when every domain has signed', () => {
    expect(holderOf({ domainReviews: [] }, false)).toBe('The intake team');
    expect(holderOf({ domainReviews: [review('signedOff')] }, false)).toBe('The intake team');
  });
});

describe('namedHolder: the list row names only a person', () => {
  it('adds With <name> only when someone is named', () => {
    expect(namedHolder('Bea Lin')).toBe('With Bea Lin');
    expect(namedHolder(undefined)).toBeUndefined();
  });
});
