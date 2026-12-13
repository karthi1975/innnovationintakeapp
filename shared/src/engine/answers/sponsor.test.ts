import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sponsorProblem, type SponsorFacts } from './sponsor.ts';

const q = { label: 'Sponsor', type: 'approvedSponsor' };
const facts = (over: Partial<SponsorFacts> = {}): SponsorFacts => ({ activeIds: ['s1'], directoryAllowed: false, ...over });

describe('sponsorProblem', () => {
  it('accepts an active sponsor', () => {
    expect(sponsorProblem(q, { sponsorId: 's1', displayName: 'A B' }, facts())).toBeUndefined();
  });
  it('refuses an inactive or unknown sponsor with the contact-free message', () => {
    expect(sponsorProblem(q, { sponsorId: 's2', displayName: 'C D' }, facts())).toBe(
      'C D is no longer an approved sponsor. Choose another sponsor from the list.',
    );
  });
  it('refuses an answer with no sponsor id unless the directory is allowed', () => {
    const v = { displayName: 'E F', manual: true };
    expect(sponsorProblem(q, v, facts())).toBe('“E F” is not on the approved list. Choose your sponsor from the list.');
    expect(sponsorProblem(q, v, facts({ directoryAllowed: true }))).toBeUndefined();
  });
  it('does not judge other types, empty answers or malformed values (shape is validateAnswer)', () => {
    expect(sponsorProblem({ label: 'P', type: 'person' }, { displayName: 'E F' }, facts())).toBeUndefined();
    expect(sponsorProblem(q, undefined, facts())).toBeUndefined();
    expect(sponsorProblem(q, 'text', facts())).toBeUndefined();
    expect(sponsorProblem(q, { displayName: ' ' }, facts())).toBeUndefined();
  });
  it('holds no question id literal (the rule is keyed on the field type)', () => {
    const src = readFileSync(new URL('./sponsor.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/['"`](?:strat|fact|q|sec)\.[a-z]/i);
  });
});
