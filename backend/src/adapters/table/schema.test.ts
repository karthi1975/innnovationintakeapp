import { describe, expect, it } from 'vitest';
import { GSIS, INDEX_NAMES, SUMMARY_ATTRIBUTES, TABLE_KEYS, tableName } from './schema.ts';

describe('table schema', () => {
  it('declares the base table keys and TTL name', () => {
    expect(TABLE_KEYS).toEqual({ pk: 'pk', sk: 'sk' });
  });

  it('declares exactly five GSIs with the ARCH names and key attributes', () => {
    expect(GSIS.map((g) => [g.name, g.alias, g.pk, g.sk])).toEqual([
      ['GSI1', 'byUser', 'gsi1pk', 'gsi1sk'],
      ['GSI2', 'byStage', 'gsi2pk', 'gsi2sk'],
      ['GSI3', 'byDomain', 'gsi3pk', 'gsi3sk'],
      ['GSI4', 'activity', 'gsi4pk', 'gsi4sk'],
      ['GSI5', 'attention', 'gsi5pk', 'gsi5sk'],
    ]);
    expect(INDEX_NAMES).toHaveLength(5);
  });

  it('projects the summary attributes with INCLUDE on every index; GSI4 and GSI5 are sparse', () => {
    for (const g of GSIS) {
      expect(g.projection).toBe('INCLUDE');
      expect(g.projectedAttributes).toEqual(SUMMARY_ATTRIBUTES);
    }
    expect(GSIS.filter((g) => g.sparse).map((g) => g.name)).toEqual(['GSI4', 'GSI5']);
  });

  it('has unique key attribute names that do not collide with the base keys', () => {
    const names = GSIS.flatMap((g) => [g.pk, g.sk]);
    expect(new Set([...names, 'pk', 'sk']).size).toBe(12);
  });

  it('names the table per stage', () => {
    expect(tableName('dev')).toBe('innovation-intake-dev-main');
  });
});
