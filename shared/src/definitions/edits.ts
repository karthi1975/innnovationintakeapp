// Typed edits to a draft definition (ARCH "Definition lifecycle", Edit). Pure and total: `applyEdit` returns a new
// definition or a plain-language refusal, never throws, never mutates its input. The server applies edits with it,
// and the editor can use the same function to update its own copy without waiting for the network.
//
// An edit changes ONE entity (a question, a view, a routing rule, ...). `entityKeyOf` names it, so the server can
// refuse an edit when someone else changed that entity after the editor last looked (entity revisions).
import type { DocumentKind, DoorProfile, DoorRequirement } from './doors.ts';
import type {
  AiTaskConfig,
  Condition,
  Definition,
  DerivedFact,
  Domain,
  DomainRouting,
  Question,
  Rubric,
  RoutingExample,
  Section,
  Stage,
  Transition,
  View,
} from './types.ts';

/** The lists of an editable definition, each holding entities that have an id. */
export const EDIT_COLLECTIONS = ['section', 'question', 'view', 'domain', 'routingRule', 'routingExample', 'derivedFact', 'stage', 'transition', 'rubric', 'aiTask', 'doorRequirement', 'documentKind', 'doorProfile'] as const;
export type EditCollection = (typeof EDIT_COLLECTIONS)[number];

export interface EditItems {
  section: Section;
  question: Question;
  view: View;
  domain: Domain;
  routingRule: DomainRouting;
  routingExample: RoutingExample;
  derivedFact: DerivedFact;
  stage: Stage;
  transition: Transition;
  rubric: Rubric;
  aiTask: AiTaskConfig;
  doorRequirement: DoorRequirement;
  documentKind: DocumentKind;
  doorProfile: DoorProfile;
}

/** The field that identifies an entity inside its list: a routing rule is named by its domain, an AI task by its kind. */
export const ID_FIELD: Readonly<Record<EditCollection, 'id' | 'domain' | 'kind'>> = {
  section: 'id',
  question: 'id',
  view: 'id',
  domain: 'id',
  routingRule: 'domain',
  routingExample: 'id',
  derivedFact: 'id',
  stage: 'id',
  transition: 'id',
  rubric: 'id',
  aiTask: 'kind',
  doorRequirement: 'id',
  documentKind: 'id',
  doorProfile: 'domain',
};

/** Optional fields that `clear` may remove. Required fields are never removable, so an edit cannot break the shape. */
export const CLEARABLE_FIELDS: Readonly<Record<EditCollection, readonly string[]>> = {
  section: ['intro'],
  question: ['shortLabel', 'help', 'caption', 'options', 'required', 'visibleWhen', 'constraints', 'pageGroup', 'carryForward', 'source', 'columns', 'maxRows', 'aiExcluded', 'decisionOutcome', 'scope'],
  view: ['contextViewIds'],
  domain: [],
  routingRule: [],
  routingExample: ['manualDecisions', 'overrides', 'expectUndetermined'],
  derivedFact: [],
  stage: ['signOffOpen'],
  transition: ['confirm', 'effects'],
  rubric: [],
  aiTask: ['targetViewId', 'rubricId', 'maxItems'],
  doorRequirement: ['openQuestions', 'resultViewId'],
  documentKind: [],
  doorProfile: [],
};

type SetOf<T, K extends PropertyKey> = T extends unknown ? Partial<Omit<T, K>> : never;

export type AddEdit = { [K in EditCollection]: { op: 'add'; collection: K; item: EditItems[K]; index?: number } }[EditCollection];
export type UpdateEdit = {
  [K in EditCollection]: { op: 'update'; collection: K; id: string; set?: SetOf<EditItems[K], 'id' | 'domain' | 'kind'>; clear?: string[] };
}[EditCollection];
export interface RemoveEdit {
  op: 'remove';
  collection: EditCollection;
  id: string;
}
/** Reorders within the list (`toIndex` is the new 0-based position). A question may also change section. */
export interface MoveEdit {
  op: 'move';
  collection: EditCollection;
  id: string;
  toIndex: number;
  toSectionId?: string;
}
/** Show or hide a question depending on earlier answers. `null` removes the rule (always shown). */
export interface SetVisibleWhenEdit {
  op: 'setVisibleWhen';
  questionId: string;
  condition: Condition | null;
}
export interface SetRequiredEdit {
  op: 'setRequired';
  questionId: string;
  required: boolean | Condition;
}
export interface ViewAddQuestionEdit {
  op: 'viewAddQuestion';
  viewId: string;
  questionId: string;
  index?: number;
}
export interface ViewRemoveQuestionEdit {
  op: 'viewRemoveQuestion';
  viewId: string;
  questionId: string;
}
/** Must list exactly the questions the view already has. */
export interface ViewReorderQuestionsEdit {
  op: 'viewReorderQuestions';
  viewId: string;
  questionIds: string[];
}
export interface SetInitialStageEdit {
  op: 'setInitialStage';
  stageId: string;
}

export type DefinitionEdit =
  | AddEdit
  | UpdateEdit
  | RemoveEdit
  | MoveEdit
  | SetVisibleWhenEdit
  | SetRequiredEdit
  | ViewAddQuestionEdit
  | ViewRemoveQuestionEdit
  | ViewReorderQuestionsEdit
  | SetInitialStageEdit;

export const EDIT_OPS = ['add', 'update', 'remove', 'move', 'setVisibleWhen', 'setRequired', 'viewAddQuestion', 'viewRemoveQuestion', 'viewReorderQuestions', 'setInitialStage'] as const;

export type EditFailureCode = 'NOT_FOUND' | 'DUPLICATE' | 'INVALID';
export type EditResult = { ok: true; definition: Definition; entity: string } | { ok: false; code: EditFailureCode; message: string };

/** `question:q.name`, `routingRule:security`, `workflow`. The key a revision is kept under. */
export const entityKey = (collection: EditCollection, id: string): string => `${collection}:${id}`;

/** The one entity an edit changes. Never throws. */
export function entityKeyOf(edit: DefinitionEdit): string {
  switch (edit.op) {
    case 'add':
      return entityKey(edit.collection, String((edit.item as unknown as Record<string, unknown>)?.[ID_FIELD[edit.collection]] ?? ''));
    case 'update':
    case 'remove':
    case 'move':
      return entityKey(edit.collection, edit.id);
    case 'setVisibleWhen':
    case 'setRequired':
      return entityKey('question', edit.questionId);
    case 'viewAddQuestion':
    case 'viewRemoveQuestion':
    case 'viewReorderQuestions':
      return entityKey('view', edit.viewId);
    case 'setInitialStage':
      return 'workflow';
  }
}

/** A plain name for an entity key, for messages: `question "q.name"`. */
export function describeEntityKey(key: string): string {
  if (key === 'workflow') return 'the workflow';
  const at = key.indexOf(':');
  if (at < 0) return key;
  const names: Record<string, string> = { routingRule: 'routing rule', routingExample: 'routing example', derivedFact: 'derived fact', aiTask: 'AI task', doorRequirement: 'IT domain requirement', documentKind: 'document kind', doorProfile: 'IT domain profile' };
  const kind = key.slice(0, at);
  return `${names[kind] ?? kind} "${key.slice(at + 1)}"`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fail = (code: EditFailureCode, message: string): EditResult => ({ ok: false, code, message });

/** The door lists are optional in a definition; `create` adds an empty one so an add has somewhere to go. */
function doorList<T>(def: Definition, key: 'doorRequirements' | 'documentKinds' | 'doorProfiles', create: boolean): T[] {
  if (def[key] === undefined) {
    if (!create) return [];
    (def as unknown as Record<string, unknown[]>)[key] = [];
  }
  return def[key] as unknown as T[];
}

function listOf(def: Definition, collection: EditCollection, create = false): Record<string, unknown>[] {
  switch (collection) {
    case 'section':
      return def.sections as unknown as Record<string, unknown>[];
    case 'question':
      return def.questions as unknown as Record<string, unknown>[];
    case 'view':
      return def.views as unknown as Record<string, unknown>[];
    case 'domain':
      return def.domains as unknown as Record<string, unknown>[];
    case 'routingRule':
      return def.routing.rules as unknown as Record<string, unknown>[];
    case 'routingExample':
      return def.routing.examples as unknown as Record<string, unknown>[];
    case 'derivedFact':
      return def.routing.derivedFacts as unknown as Record<string, unknown>[];
    case 'stage':
      return def.workflow.stages as unknown as Record<string, unknown>[];
    case 'transition':
      return def.workflow.transitions as unknown as Record<string, unknown>[];
    case 'rubric':
      return def.rubrics as unknown as Record<string, unknown>[];
    case 'aiTask':
      return def.aiTasks as unknown as Record<string, unknown>[];
    case 'doorRequirement':
      return doorList<Record<string, unknown>>(def, 'doorRequirements', create);
    case 'documentKind':
      return doorList<Record<string, unknown>>(def, 'documentKinds', create);
    case 'doorProfile':
      return doorList<Record<string, unknown>>(def, 'doorProfiles', create);
  }
}

const NAME: Record<EditCollection, string> = {
  section: 'section',
  question: 'question',
  view: 'view',
  domain: 'domain',
  routingRule: 'routing rule',
  routingExample: 'routing example',
  derivedFact: 'derived fact',
  stage: 'stage',
  transition: 'transition',
  rubric: 'rubric',
  aiTask: 'AI task',
  doorRequirement: 'IT domain requirement',
  documentKind: 'document kind',
  doorProfile: 'IT domain profile',
};

const clone = (def: Definition): Definition => structuredClone(def);

/** The entity an edit leaves behind (null after a removal), so callers can validate it. */
export function editedItem(def: Definition, collection: EditCollection, id: string): unknown {
  return listOf(def, collection).find((x) => x[ID_FIELD[collection]] === id) ?? null;
}

function renumberSections(def: Definition): void {
  def.sections.forEach((s, i) => {
    s.order = i + 1;
  });
}

export function applyEdit(definition: Definition, edit: DefinitionEdit): EditResult {
  const next = clone(definition);
  const entity = entityKeyOf(edit);
  const done = (): EditResult => ({ ok: true, definition: next, entity });

  switch (edit.op) {
    case 'add': {
      const idField = ID_FIELD[edit.collection];
      const item = edit.item as unknown;
      if (!isObj(item)) return fail('INVALID', `A ${NAME[edit.collection]} must be an object.`);
      const id = item[idField];
      if (typeof id !== 'string' || id.trim() === '') return fail('INVALID', `The new ${NAME[edit.collection]} needs an "${idField}".`);
      const list = listOf(next, edit.collection, true);
      if (list.some((x) => x[idField] === id)) return fail('DUPLICATE', `There is already a ${NAME[edit.collection]} "${id}". Choose another id.`);
      const at = edit.index === undefined ? list.length : Math.min(Math.max(0, edit.index), list.length);
      list.splice(at, 0, structuredClone(item));
      if (edit.collection === 'section') renumberSections(next);
      return done();
    }
    case 'update': {
      const idField = ID_FIELD[edit.collection];
      const target = listOf(next, edit.collection).find((x) => x[idField] === edit.id);
      if (!target) return fail('NOT_FOUND', `There is no ${NAME[edit.collection]} "${edit.id}".`);
      const set = (edit.set ?? {}) as Record<string, unknown>;
      if (idField in set) return fail('INVALID', `The ${idField} of a ${NAME[edit.collection]} cannot be changed. Add a new one and remove this one.`);
      if (edit.collection === 'doorRequirement' && 'kind' in set) return fail('INVALID', 'The kind of an IT domain requirement cannot be changed. Add a new one and remove this one.');
      const clearable = CLEARABLE_FIELDS[edit.collection];
      for (const field of edit.clear ?? []) {
        if (!clearable.includes(field)) return fail('INVALID', `"${field}" cannot be cleared on a ${NAME[edit.collection]}; it is required.`);
        delete target[field];
      }
      for (const [field, value] of Object.entries(set)) {
        if (value === undefined) continue;
        target[field] = structuredClone(value);
      }
      return done();
    }
    case 'remove': {
      const idField = ID_FIELD[edit.collection];
      const list = listOf(next, edit.collection);
      const at = list.findIndex((x) => x[idField] === edit.id);
      if (at < 0) return fail('NOT_FOUND', `There is no ${NAME[edit.collection]} "${edit.id}".`);
      list.splice(at, 1);
      if (edit.collection === 'section') renumberSections(next);
      return done();
    }
    case 'move': {
      const idField = ID_FIELD[edit.collection];
      const list = listOf(next, edit.collection);
      const at = list.findIndex((x) => x[idField] === edit.id);
      if (at < 0) return fail('NOT_FOUND', `There is no ${NAME[edit.collection]} "${edit.id}".`);
      if (!Number.isInteger(edit.toIndex) || edit.toIndex < 0 || edit.toIndex >= list.length) {
        return fail('INVALID', `The position ${edit.toIndex} is outside the list of ${list.length}.`);
      }
      const [item] = list.splice(at, 1);
      if (!item) return fail('NOT_FOUND', `There is no ${NAME[edit.collection]} "${edit.id}".`);
      if (edit.toSectionId !== undefined) {
        if (edit.collection !== 'question') return fail('INVALID', 'Only a question can be moved to another section.');
        item['sectionId'] = edit.toSectionId;
      }
      list.splice(edit.toIndex, 0, item);
      if (edit.collection === 'section') renumberSections(next);
      return done();
    }
    case 'setVisibleWhen':
    case 'setRequired': {
      const q = next.questions.find((x) => x.id === edit.questionId);
      if (!q) return fail('NOT_FOUND', `There is no question "${edit.questionId}".`);
      if (edit.op === 'setVisibleWhen') {
        if (edit.condition === null) delete q.visibleWhen;
        else q.visibleWhen = structuredClone(edit.condition);
      } else {
        q.required = structuredClone(edit.required);
      }
      return done();
    }
    case 'viewAddQuestion':
    case 'viewRemoveQuestion':
    case 'viewReorderQuestions': {
      const view = next.views.find((v) => v.id === edit.viewId);
      if (!view) return fail('NOT_FOUND', `There is no view "${edit.viewId}".`);
      if (edit.op === 'viewAddQuestion') {
        if (view.questionIds.includes(edit.questionId)) return fail('DUPLICATE', `The view "${view.title}" already lists "${edit.questionId}".`);
        const at = edit.index === undefined ? view.questionIds.length : Math.min(Math.max(0, edit.index), view.questionIds.length);
        view.questionIds.splice(at, 0, edit.questionId);
      } else if (edit.op === 'viewRemoveQuestion') {
        const at = view.questionIds.indexOf(edit.questionId);
        if (at < 0) return fail('NOT_FOUND', `The view "${view.title}" does not list "${edit.questionId}".`);
        view.questionIds.splice(at, 1);
      } else {
        const same = edit.questionIds.length === view.questionIds.length && new Set(edit.questionIds).size === edit.questionIds.length && edit.questionIds.every((id) => view.questionIds.includes(id));
        if (!same) return fail('INVALID', `A new order must list exactly the questions the view "${view.title}" already has, each once.`);
        view.questionIds = [...edit.questionIds];
      }
      return done();
    }
    case 'setInitialStage': {
      if (!next.workflow.stages.some((s) => s.id === edit.stageId)) return fail('NOT_FOUND', `There is no stage "${edit.stageId}".`);
      next.workflow.initial = edit.stageId;
      return done();
    }
  }
}
