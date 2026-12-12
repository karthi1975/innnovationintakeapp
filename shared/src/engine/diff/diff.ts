// diffDefinitions(prev, next): what an Admin sees on the publish screen and in version history.
// Pure and total. Entries are flat and ordered (kind order, then document order) so a screen can
// group them by `kind` and `change` without further work.
import type { Definition } from '../../definitions/types.ts';

export type DiffEntityKind =
  | 'section'
  | 'question'
  | 'option'
  | 'view'
  | 'domain'
  | 'routingRule'
  | 'routingExample'
  | 'derivedFact'
  | 'stage'
  | 'transition'
  | 'rubric'
  | 'aiTask'
  | 'doorRequirement'
  | 'documentKind'
  | 'doorProfile';

export type DiffChange = 'added' | 'removed' | 'changed';

export interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface DiffEntry {
  kind: DiffEntityKind;
  change: DiffChange;
  id: string;
  /** For options: the question they belong to. */
  parentId?: string;
  /** Human name of the entity (its label or title when it has one). */
  label: string;
  /** One line the publish screen can show as is. */
  summary: string;
  /** Present when change is 'changed'. */
  fields?: FieldChange[];
}

export interface DefinitionDiff {
  entries: DiffEntry[];
  counts: Record<DiffChange, number>;
  isEmpty: boolean;
}

type Keyed = { key: string; value: Record<string, unknown>; parentId?: string };
const NAMES: Record<DiffEntityKind, string> = {
  section: 'section',
  question: 'question',
  option: 'option',
  view: 'view',
  domain: 'domain',
  routingRule: 'routing rule',
  routingExample: 'routing example',
  derivedFact: 'derived fact',
  stage: 'stage',
  transition: 'transition',
  rubric: 'rubric',
  aiTask: 'AI task',
  doorRequirement: 'requirement',
  documentKind: 'kind of document',
  doorProfile: 'IT domain guidance and contacts',
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Key-order independent structural equality for plain JSON. */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => k in b && jsonEqual(a[k], b[k]));
  }
  return false;
}

function keyed(items: readonly unknown[], keyOf: (item: Record<string, unknown>) => string): Keyed[] {
  const seen = new Map<string, number>();
  const out: Keyed[] = [];
  for (const item of items) {
    if (!isObj(item)) continue;
    const base = keyOf(item);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({ key: n === 1 ? base : `${base}#${n}`, value: item });
  }
  return out;
}

function nameOf(v: Record<string, unknown>, fallback: string): string {
  // A door profile has no name of its own; its key is the domain id.
  for (const f of ['label', 'title']) if (typeof v[f] === 'string' && v[f] !== '') return v[f] as string;
  return fallback;
}

function fieldChanges(a: Record<string, unknown>, b: Record<string, unknown>, skip: readonly string[]): FieldChange[] {
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => !skip.includes(f));
  return fields.filter((f) => !jsonEqual(a[f], b[f])).map((field) => ({ field, before: a[field], after: b[field] }));
}

function diffKind(
  kind: DiffEntityKind,
  prev: Keyed[],
  next: Keyed[],
  skip: readonly string[] = [],
  onPair?: (key: string, a: Record<string, unknown>, b: Record<string, unknown>) => DiffEntry[],
): DiffEntry[] {
  const out: DiffEntry[] = [];
  const nextByKey = new Map(next.map((n) => [n.key, n] as const));
  const prevByKey = new Map(prev.map((p) => [p.key, p] as const));
  const entry = (change: DiffChange, k: Keyed, fields?: FieldChange[]): DiffEntry => {
    const label = nameOf(k.value, k.key);
    const e: DiffEntry = {
      kind,
      change,
      id: k.key,
      label,
      summary:
        change === 'changed'
          ? `Changed ${NAMES[kind]} "${label}": ${(fields ?? []).map((f) => f.field).join(', ')}`
          : `${change === 'added' ? 'Added' : 'Removed'} ${NAMES[kind]} "${label}"`,
    };
    if (k.parentId !== undefined) e.parentId = k.parentId;
    if (fields) e.fields = fields;
    return e;
  };
  for (const n of next) {
    const p = prevByKey.get(n.key);
    if (!p) out.push(entry('added', n));
    else {
      const fields = fieldChanges(p.value, n.value, skip);
      if (fields.length > 0) out.push(entry('changed', n, fields));
      if (onPair) out.push(...onPair(n.key, p.value, n.value));
    }
  }
  for (const p of prev) if (!nextByKey.has(p.key)) out.push(entry('removed', p));
  return out;
}

const idOf = (v: Record<string, unknown>): string => String(v['id'] ?? '');

function optionEntries(questionId: string, a: Record<string, unknown>, b: Record<string, unknown>): DiffEntry[] {
  const list = (v: Record<string, unknown>): Keyed[] =>
    keyed(Array.isArray(v['options']) ? v['options'] : [], idOf).map((k) => ({ ...k, parentId: questionId }));
  return diffKind('option', list(a), list(b));
}

/** Routing rules and door profiles are keyed by their domain. */
function ruleKey(r: Record<string, unknown>): string {
  return String(r['domain'] ?? '');
}

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function diffDefinitions(prev: Definition, next: Definition): DefinitionDiff {
  const entries: DiffEntry[] = [
    ...diffKind('section', keyed(arr(prev.sections), idOf), keyed(arr(next.sections), idOf)),
    // Options are reported on their own, so a question's own fields exclude them.
    ...diffKind('question', keyed(arr(prev.questions), idOf), keyed(arr(next.questions), idOf), ['options'], optionEntries),
    ...diffKind('view', keyed(arr(prev.views), idOf), keyed(arr(next.views), idOf)),
    ...diffKind('domain', keyed(arr(prev.domains), idOf), keyed(arr(next.domains), idOf)),
    ...diffKind('routingRule', keyed(arr(prev.routing?.rules), ruleKey), keyed(arr(next.routing?.rules), ruleKey)),
    ...diffKind('derivedFact', keyed(arr(prev.routing?.derivedFacts), idOf), keyed(arr(next.routing?.derivedFacts), idOf)),
    ...diffKind('routingExample', keyed(arr(prev.routing?.examples), idOf), keyed(arr(next.routing?.examples), idOf)),
    ...diffKind('stage', keyed(arr(prev.workflow?.stages), idOf), keyed(arr(next.workflow?.stages), idOf)),
    ...diffKind('transition', keyed(arr(prev.workflow?.transitions), idOf), keyed(arr(next.workflow?.transitions), idOf)),
    ...diffKind('rubric', keyed(arr(prev.rubrics), idOf), keyed(arr(next.rubrics), idOf)),
    ...diffKind('aiTask', keyed(arr(prev.aiTasks), (t) => String(t['kind'] ?? '')), keyed(arr(next.aiTasks), (t) => String(t['kind'] ?? ''))),
    // IT-domain items (absent on a definition without door requirements, so nothing is added to such a diff).
    ...diffKind('doorRequirement', keyed(arr(prev.doorRequirements), idOf), keyed(arr(next.doorRequirements), idOf)),
    ...diffKind('documentKind', keyed(arr(prev.documentKinds), idOf), keyed(arr(next.documentKinds), idOf)),
    ...diffKind('doorProfile', keyed(arr(prev.doorProfiles), ruleKey), keyed(arr(next.doorProfiles), ruleKey)),
  ];
  const counts: Record<DiffChange, number> = { added: 0, removed: 0, changed: 0 };
  for (const e of entries) counts[e.change] += 1;
  // Workflow entry point is part of the stage list on screen.
  if (prev.workflow?.initial !== next.workflow?.initial) {
    entries.push({
      kind: 'stage',
      change: 'changed',
      id: '(initial stage)',
      label: 'Initial stage',
      summary: `Changed the initial stage from "${String(prev.workflow?.initial)}" to "${String(next.workflow?.initial)}"`,
      fields: [{ field: 'initial', before: prev.workflow?.initial, after: next.workflow?.initial }],
    });
    counts.changed += 1;
  }
  return { entries, counts, isEmpty: entries.length === 0 };
}
