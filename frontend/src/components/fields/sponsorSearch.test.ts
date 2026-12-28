import { describe, expect, it } from 'vitest';
import { foldForSearch, sponsorMatches } from './sponsorSearch.ts';

const LUKASZ = { name: 'Łukasz Wójcik', email: 'l.w@example.org', department: 'Patient Services', title: 'Director' };

describe('finding a sponsor by typed words', () => {
  it.each(['Lukasz', 'Luk', 'wojcik', 'LUKASZ WOJCIK', 'Łukasz', 'łuk', 'Wójcik', 'patient', 'l.w@'])('"%s" finds Łukasz Wójcik', (typed) => {
    expect(sponsorMatches(LUKASZ, typed)).toBe(true);
  });
  it('spaces around the words do not matter, no words finds everybody, and other words find nobody', () => {
    expect(sponsorMatches(LUKASZ, '  luk ')).toBe(true);
    expect(sponsorMatches(LUKASZ, '  ')).toBe(true);
    expect(sponsorMatches(LUKASZ, 'lucas')).toBe(false);
  });
  it('letters that do not come apart are read as the plain ones people type', () => {
    expect(foldForSearch('Søren Đorđe Strauß Æsir Œuvre Þór Guðrún Işık Ħal STRAẞE')).toBe('soren dorde strauss aesir oeuvre thor gudrun isik hal strasse');
  });
  it('a name in another alphabet is left as it is', () => {
    expect(foldForSearch('王小明 Иван')).toBe('王小明 иван');
  });
});
