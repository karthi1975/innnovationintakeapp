// S1 (ARCH-all-screens ADR-S2): one shape of progress for every screen. Pure: no access rule lives here.
import { describe, expect, it } from 'vitest';
import { domainStates, domainStatesSentence, isWorking, signOffIsCurrent } from './domainStates.ts';

const A = '2026-12-01T09:00:00.000Z';
const B = '2026-12-02T09:00:00.000Z';
const C = '2026-12-03T09:00:00.000Z';
const domains = [
  { domain: 'security', label: 'Security' },
  { domain: 'legal', label: 'Legal' },
  { domain: 'data', label: 'Data' },
];
const base = { domains, since: A };

describe('domainStates', () => {
  it('a domain with no review yet, and no saved answer, is waiting; its since is when it was asked', () => {
    expect(domainStates({ ...base, reviews: [] })).toEqual([
      { domain: 'security', label: 'Security', state: 'waiting', since: A },
      { domain: 'legal', label: 'Legal', state: 'waiting', since: A },
      { domain: 'data', label: 'Data', state: 'waiting', since: A },
    ]);
  });

  it('uses the review\'s own opening time as since while it waits', () => {
    expect(domainStates({ ...base, reviews: [{ domain: 'legal', status: 'awaiting', openedAt: B }] }).find((s) => s.domain === 'legal')).toMatchObject({ state: 'waiting', since: B });
  });

  it('is working only when somebody saved something: in progress, or complete with something saved', () => {
    const reviews = [{ domain: 'security', status: 'awaiting' as const, openedAt: A }];
    const state = (s: string, touched?: boolean) =>
      domainStates({ ...base, reviews, items: [{ domain: 'security', state: s as never, ...(touched === undefined ? {} : { touched }) }] }).find((x) => x.domain === 'security')!.state;
    expect(state('inProgress')).toBe('working');
    expect(state('complete', true)).toBe('working');
    // Complete only because every question is optional and nothing was saved: nobody has worked on it.
    expect(state('complete', false)).toBe('waiting');
    expect(state('complete')).toBe('waiting');
    for (const s of ['notStarted', 'mayApply', 'notOpenYet', 'outOfDate', 'waived', 'inactive', 'notApplicable']) expect(state(s, true), s).toBe('waiting');
    expect(isWorking({ state: 'inProgress' })).toBe(true);
    expect(isWorking({ state: 'complete', touched: true })).toBe(true);
    expect(isWorking({ state: 'complete', touched: false })).toBe(false);
  });

  it('a type with no domain questions never shows working', () => {
    expect(domainStates({ ...base, reviews: [], items: [] }).every((s) => s.state === 'waiting')).toBe(true);
    expect(domainStates({ ...base, reviews: [] }).every((s) => s.state === 'waiting')).toBe(true);
  });

  it('a sign-off on the answers as they are now is signedOff, with the time it was signed', () => {
    const reviews = [{ domain: 'security', status: 'signedOff' as const, openedAt: A, signedOffAt: B, answersHash: 'h1' }];
    expect(domainStates({ ...base, reviews, currentHash: () => 'h1' }).find((s) => s.domain === 'security')).toMatchObject({ state: 'signedOff', since: B });
  });

  it('a sign-off on answers that changed since is again', () => {
    const reviews = [{ domain: 'security', status: 'signedOff' as const, openedAt: A, signedOffAt: B, answersHash: 'h1' }];
    expect(domainStates({ ...base, reviews, currentHash: () => 'h2' }).find((s) => s.domain === 'security')).toMatchObject({ state: 'again', since: B });
  });

  it('a review sent back (needsReReview) is again, and again wins over working', () => {
    const reviews = [{ domain: 'security', status: 'needsReReview' as const, openedAt: A, signedOffAt: B }];
    const out = domainStates({ ...base, reviews, items: [{ domain: 'security', state: 'inProgress' }] });
    expect(out.find((s) => s.domain === 'security')?.state).toBe('again');
  });

  it('D8: with a way to read today\'s hash, a sign-off with no stored hash is out of date (the rule governance uses); without one it is taken as stored', () => {
    const reviews = [{ domain: 'security', status: 'signedOff' as const, openedAt: A, signedOffAt: B, answersHash: 'h1' }, { domain: 'legal', status: 'signedOff' as const, openedAt: A, signedOffAt: B }];
    expect(domainStates({ ...base, reviews }).map((s) => s.state).slice(0, 2)).toEqual(['signedOff', 'signedOff']);
    expect(domainStates({ ...base, reviews, currentHash: () => 'other' }).map((s) => s.state).slice(0, 2)).toEqual(['again', 'again']);
    expect(domainStates({ ...base, reviews, currentHash: () => 'h1' }).map((s) => s.state).slice(0, 2)).toEqual(['signedOff', 'again']);
    expect(signOffIsCurrent(undefined, 'h')).toBe(false);
    expect(signOffIsCurrent('h', 'h')).toBe(true);
    expect(signOffIsCurrent('h', 'g')).toBe(false);
  });

  it('leaves out a domain that is no longer on the request, even if a review of it is still stored', () => {
    const reviews = [{ domain: 'ai', status: 'signedOff' as const, openedAt: A, signedOffAt: B }];
    expect(domainStates({ ...base, reviews }).map((s) => s.domain)).toEqual(['security', 'legal', 'data']);
  });

  it('keeps the order of the domains it is given', () => {
    expect(domainStates({ ...base, domains: [...domains].reverse(), reviews: [] }).map((s) => s.domain)).toEqual(['data', 'legal', 'security']);
  });

  it('holds no access rule: nothing about who has it or a flag is in its output', () => {
    const out = domainStates({ ...base, reviews: [{ domain: 'security', status: 'awaiting', openedAt: A }] });
    for (const s of out) expect(Object.keys(s).sort()).toEqual(['domain', 'label', 'since', 'state']);
  });
});

describe('domainStatesSentence', () => {
  const s = (state: 'signedOff' | 'working' | 'waiting' | 'again') => ({ domain: state, label: state, state, since: C });
  it('says every count in words, for a screen reader', () => {
    expect(domainStatesSentence([s('signedOff'), s('working'), s('waiting'), s('waiting'), s('waiting')])).toBe('5 IT domains: 1 signed off, 1 working on it, 3 waiting');
  });
  it('leaves out a count of zero, says one domain in the singular, and names a sign-off to look at again', () => {
    expect(domainStatesSentence([s('waiting')])).toBe('1 IT domain: 1 waiting');
    expect(domainStatesSentence([s('signedOff'), s('again')])).toBe('2 IT domains: 1 signed off, 1 needs another look');
  });
  it('says nothing when there are no domains', () => expect(domainStatesSentence([])).toBe(''));
});
