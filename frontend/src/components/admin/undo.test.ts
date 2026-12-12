import { describe, expect, it } from 'vitest';
import { innovationDefinition } from '../../test/fakeAdminApi.ts';
import { entrySentence, selectionForEntry } from './editorModel.ts';
import { inverseEdit } from './undo.ts';
import { withDoors } from '../../test/doorsAdminFixture.ts';
import type { Definition } from '@intake/shared/definitions/types';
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

describe('IT-domain items now come from the shared diff, and agree with the browser-side rules', () => {
  const published = withDoors(innovationDefinition());
  const none = (): Definition => structuredClone(published);
  const entries = (now: Definition) => diffDefinitions(published, now).entries;

  it('finds nothing when nothing changed', () => {
    expect(entries(none())).toEqual([]);
  });

  it('a changed field is set back, an added item removed, a removed item added back in place', () => {
    const now = none();
    now.doorRequirements![1]!.label = 'Renamed';
    now.documentKinds!.push({ id: 'k2', label: 'Another', description: '', acceptedExtensions: ['pdf'], templateUrl: null, extractor: 'none', contact: null });
    now.doorProfiles = [];
    const list = entries(now);
    expect(list.map((e) => [e.kind, e.change, e.id])).toEqual([
      ['doorRequirement', 'changed', 'd1.irq'],
      ['documentKind', 'added', 'k2'],
      ['doorProfile', 'removed', 'd1'],
    ]);
    expect(inverseEdit(list[0]!, published, now)).toEqual({ op: 'update', collection: 'doorRequirement', id: 'd1.irq', set: { label: 'Risk form' } });
    expect(inverseEdit(list[1]!, published, now)).toEqual({ op: 'remove', collection: 'documentKind', id: 'k2' });
    expect(inverseEdit(list[2]!, published, now)).toMatchObject({ op: 'add', collection: 'doorProfile', index: 0, item: { domain: 'd1' } });
  });

  it('a field the item gained is cleared where the editing rules allow it', () => {
    const now = none();
    (now.doorRequirements![2] as { resultViewId?: string }).resultViewId = 'dv1';
    expect(inverseEdit(entries(now)[0]!, published, now)).toEqual({ op: 'update', collection: 'doorRequirement', id: 'd1.hecvat', set: {}, clear: ['resultViewId'] });
  });

  it('has no undo where one edit cannot put the item back', () => {
    const before = withDoors(innovationDefinition());
    delete (before.doorRequirements![1] as { helpContact?: unknown }).helpContact;
    const now = structuredClone(before);
    (now.doorRequirements![1] as { helpContact?: unknown }).helpContact = { name: 'Example Desk', email: 'door-contact@example.org' };
    expect(inverseEdit(diffDefinitions(before, now).entries[0]!, before, now)).toBeNull();
  });

  it('says it in words and goes to the editor', () => {
    const now = none();
    now.doorRequirements![1]!.label = 'Renamed';
    now.doorProfiles = [{ domain: 'd1', guidance: 'Changed.', contacts: [] }];
    const [req, profile] = entries(now);
    expect(entrySentence(req!)).toBe('Changed the name of the requirement “Renamed”');
    expect(selectionForEntry(req!)).toEqual({ area: 'doorRequirement', id: 'd1.irq' });
    expect(entrySentence(profile!, now.domains)).toBe(`Changed the guidance of the guidance and contacts “Guidance and contacts of ${now.domains.find((d) => d.id === 'd1')!.label}”`);
    expect(selectionForEntry(profile!)).toEqual({ area: 'door', id: 'd1' });
  });
});
