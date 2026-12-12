/**
 * "Undo this change": the edit that puts one changed item back as it is in the published version. It exists only
 * where the item can be put back with one typed edit (a change to a field, an added item removed, a removed item
 * added again); anything else has no button.
 */
import { CLEARABLE_FIELDS, ID_FIELD, type DefinitionEdit, type EditCollection, type EditItems } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import type { DiffEntityKind, DiffEntry } from '@intake/shared/engine/diff/index';

const COLLECTION: Partial<Record<DiffEntityKind, EditCollection>> = {
  section: 'section',
  question: 'question',
  view: 'view',
  domain: 'domain',
  routingRule: 'routingRule',
  routingExample: 'routingExample',
  derivedFact: 'derivedFact',
  stage: 'stage',
  transition: 'transition',
  rubric: 'rubric',
  aiTask: 'aiTask',
  doorRequirement: 'doorRequirement',
  documentKind: 'documentKind',
  doorProfile: 'doorProfile',
};

type Rec = Record<string, unknown>;

function listOf(def: Definition, collection: EditCollection): Rec[] {
  const lists: Record<EditCollection, unknown> = {
    section: def.sections,
    question: def.questions,
    view: def.views,
    domain: def.domains,
    routingRule: def.routing.rules,
    routingExample: def.routing.examples,
    derivedFact: def.routing.derivedFacts,
    stage: def.workflow.stages,
    transition: def.workflow.transitions,
    rubric: def.rubrics,
    aiTask: def.aiTasks,
    doorRequirement: def.doorRequirements ?? [],
    documentKind: def.documentKinds ?? [],
    doorProfile: def.doorProfiles ?? [],
  };
  return lists[collection] as Rec[];
}

/** The collection an entry belongs to, or null (the entry is about something the editor cannot edit). */
export const collectionOf = (entry: DiffEntry): EditCollection | null => (entry.kind === 'option' ? 'question' : (COLLECTION[entry.kind] ?? null));

export function inverseEdit(entry: DiffEntry, published: Definition | undefined, draft: Definition): DefinitionEdit | null {
  const collection = collectionOf(entry);
  if (!collection || !published) return null;
  const idField = ID_FIELD[collection];
  // An option belongs to its question: put the question's options back as published.
  const id = entry.kind === 'option' ? (entry.parentId ?? '') : entry.id;
  const before = listOf(published, collection).find((x) => x[idField] === id);
  const now = listOf(draft, collection).find((x) => x[idField] === id);

  if (entry.kind !== 'option' && entry.change === 'added') return now ? { op: 'remove', collection, id } : null;
  if (entry.kind !== 'option' && entry.change === 'removed') {
    if (!before) return null;
    const index = listOf(published, collection).indexOf(before);
    return { op: 'add', collection, item: structuredClone(before) as unknown as EditItems[typeof collection], index } as DefinitionEdit;
  }
  if (!before || !now) return null;

  const fields = entry.kind === 'option' ? ['options'] : (entry.fields ?? []).map((f) => f.field);
  if (fields.length === 0) return null;
  if (fields.length === 1 && collection === 'question') {
    const f = fields[0]!;
    if (f === 'visibleWhen') return { op: 'setVisibleWhen', questionId: id, condition: (before['visibleWhen'] as never) ?? null };
    if (f === 'required' && before['required'] !== undefined) return { op: 'setRequired', questionId: id, required: before['required'] as boolean };
  }
  const set: Rec = {};
  const clear: string[] = [];
  for (const f of fields) {
    if (before[f] === undefined) {
      if (!CLEARABLE_FIELDS[collection].includes(f)) return null;
      clear.push(f);
    } else set[f] = structuredClone(before[f]);
  }
  return { op: 'update', collection, id, set, ...(clear.length > 0 ? { clear } : {}) } as DefinitionEdit;
}
