import { describe, expect, it } from 'vitest';
import { innovationDefinition } from '../../test/fakeAdminApi.ts';
import { inverseEdit } from './undo.ts';
import { diffDefinitions } from '@intake/shared/engine/diff/index';

describe('inverseEdit: only where one typed edit puts the item back', () => {
  const base = innovationDefinition();
  it('a changed field is set back', () => {
    const now = structuredClone(base);
    now.questions.find((q) => q.id === 'q.cost')!.label = 'Changed';
    const entry = diffDefinitions(base, now).entries[0]!;
    expect(inverseEdit(entry, base, now)).toEqual({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What will it cost?' } });
  });
  it('an added question is removed', () => {
    const now = structuredClone(base);
    now.questions.push({ ...now.questions[0]!, id: 'q.new', label: 'New' });
    const entry = diffDefinitions(base, now).entries.find((e) => e.id === 'q.new')!;
    expect(inverseEdit(entry, base, now)).toEqual({ op: 'remove', collection: 'question', id: 'q.new' });
  });
  it('a removed question is added back where it was', () => {
    const now = structuredClone(base);
    now.questions = now.questions.filter((q) => q.id !== 'q.cost');
    const entry = diffDefinitions(base, now).entries.find((e) => e.id === 'q.cost')!;
    expect(inverseEdit(entry, base, now)).toMatchObject({ op: 'add', collection: 'question', index: 1, item: { id: 'q.cost' } });
  });
});
