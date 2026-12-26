// What an edit may leave in a draft: a condition that can only hide things for ever is refused, one that is merely late is not.
import { describe, expect, it } from 'vitest';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { applyEdit, entityKeyOf } from '@intake/shared/definitions/edits';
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
