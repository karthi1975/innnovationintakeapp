import { describe, expect, it } from 'vitest';
import type { SponsorRecord } from '@intake/shared/ports/sponsors';
import { matchSponsor, normaliseSponsorName } from '../../src/ai/sponsorMatch.ts';

const actor = { oid: 'oid-ada', name: 'Ada Admin' };
const sponsor = (id: string, name: string, active = true): SponsorRecord => ({
  id,
  name,
  email: `${id}@example.org`,
  emailKey: `${id}@example.org`,
  department: 'Example Department',
  title: 'Example Title',
  active,
  createdAt: '2026-01-01T00:00:00.000Z',
  createdBy: actor,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedBy: actor,
  version: 1,
});

describe('normaliseSponsorName', () => {
  it('trims, collapses runs of whitespace and ignores case', () => {
    expect(normaliseSponsorName('  Maria   GOMEZ\t ')).toBe('maria gomez');
  });
});

describe('matchSponsor', () => {
  const list = [sponsor('s1', 'Maria Gomez'), sponsor('s2', 'Lee Example')];

  it('matches one active sponsor ignoring case and spacing', () => {
    expect(matchSponsor('  maria   gomez ', list)?.id).toBe('s1');
  });

  it('is an exact match on the whole name: a part of a name or a name with a title does not match', () => {
    expect(matchSponsor('Maria', list)).toBeNull();
    expect(matchSponsor('Dr Maria Gomez', list)).toBeNull();
  });

  it('ignores an inactive sponsor', () => {
    expect(matchSponsor('Maria Gomez', [sponsor('s1', 'Maria Gomez', false)])).toBeNull();
  });

  it('finds the active one when an inactive sponsor has the same name', () => {
    expect(matchSponsor('Maria Gomez', [sponsor('s0', 'Maria Gomez', false), sponsor('s1', 'Maria Gomez')])?.id).toBe('s1');
  });

  it('matches none when two active sponsors have that name', () => {
    expect(matchSponsor('Maria Gomez', [sponsor('s1', 'Maria Gomez'), sponsor('s3', 'MARIA GOMEZ')])).toBeNull();
  });

  it('matches none for an empty name or an empty list', () => {
    expect(matchSponsor('   ', list)).toBeNull();
    expect(matchSponsor('Maria Gomez', [])).toBeNull();
  });
});
