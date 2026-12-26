// What an edit may leave in a draft: a condition that can only hide things for ever is refused, one that is merely late is not.
import { describe, expect, it } from 'vitest';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { applyEdit, entityKeyOf } from '@intake/shared/definitions/edits';
import type { Condition } from '@intake/shared/definitions/types';
import { doorBase } from '@intake/shared/lint/doorFixtures';
import { minimalDefinition } from '@intake/shared/lint/minimalDefinition';
import type { DomainError } from '../../http/domainError.ts';
import { checkEdited } from './draft.ts';

const refused = (edit: DefinitionEdit, def = minimalDefinition()): string | null => {
  const r = applyEdit(def, edit);
  if (!r.ok) throw new Error(r.message);
  try {
    checkEdited(edit, r.definition, entityKeyOf(edit));
    return null;
  } catch (error) {
    return (error as DomainError).message;
  }
};

describe('a condition that reads a later question', () => {
  it('is refused on "shown when"', () => {
    expect(refused({ op: 'setVisibleWhen', questionId: 'q.kind', condition: { isTrue: { answer: 'q.flag' } } })).toContain('comes later');
  });
  it('is accepted on "required", where it works', () => {
    expect(refused({ op: 'setRequired', questionId: 'q.kind', required: { isTrue: { answer: 'q.flag' } } })).toBeNull();
  });
});

describe('"when it applies" of an IT domain requirement', () => {
  const update = (set: Record<string, unknown>): DefinitionEdit => ({ op: 'update', collection: 'doorRequirement', id: 'r.q', set }) as DefinitionEdit;
  const settingsWith = (appliesWhen: Condition) => ({ ...doorBase().doorRequirements![0]!.settings, appliesWhen });
  const broken = settingsWith({ eq: [{ answer: 'q.kind' }, 'opt.gone'] });

  it('is refused when it compares with an answer that does not exist', () => {
    expect(refused(update({ settings: broken }), doorBase())).toContain('opt.gone');
  });
  it('is accepted when it is sound', () => {
    expect(refused(update({ settings: settingsWith({ eq: [{ answer: 'q.kind' }, 'opt.a'] }) }), doorBase())).toBeNull();
  });
  it('never stops an admin from switching the requirement off', () => {
    const def = doorBase();
    def.doorRequirements![0]!.settings = broken;
    expect(refused(update({ status: 'inactive' }), def)).toBeNull();
  });
});
