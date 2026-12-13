import { FIELD_TYPES } from '@intake/shared/definitions/registries';
import { describe, expect, it } from 'vitest';
import { FIELD_REGISTRY } from './registry.ts';

describe('field registry (Affordances, Consistency)', () => {
  it('has exactly one control per FIELD_TYPES entry and nothing else', () => {
    expect(Object.keys(FIELD_REGISTRY).sort()).toEqual([...FIELD_TYPES].sort());
    for (const type of FIELD_TYPES) {
      expect(typeof FIELD_REGISTRY[type].Control, type).toBe('function');
      expect(typeof FIELD_REGISTRY[type].format, type).toBe('function');
    }
  });

  it('gives every field type its own control, except none shared by accident', () => {
    const controls = FIELD_TYPES.map((t) => FIELD_REGISTRY[t].Control);
    expect(new Set(controls).size).toBe(FIELD_TYPES.length);
  });
});

describe('approved sponsor registry entry (AS-8)', () => {
  it('has its own control, not the person field', () => {
    expect(FIELD_REGISTRY.approvedSponsor.Control).not.toBe(FIELD_REGISTRY.person.Control);
    expect(FIELD_REGISTRY.approvedSponsor.Control.name).toBe('AppSponsorField');
  });
});
