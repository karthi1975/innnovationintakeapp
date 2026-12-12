/**
 * The editor's pure bits: what is selected (kept in the address so Back and a copied link work), where a check's
 * entity lives, and the plain words for a change.
 */
import { describeEntityKey } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import type { DiffEntry } from '@intake/shared/engine/diff/index';
import type { LintIssue } from '@intake/shared/lint/index';

export type EditorArea = 'question' | 'newQuestion' | 'view' | 'routingRule' | 'workflow' | 'rubric' | 'door' | 'doorRequirement' | 'documentKinds' | 'documentKind' | 'library';
export interface Selection {
  area: EditorArea;
  id?: string | undefined;
}

export const AREA_NAMES: Readonly<Record<EditorArea, string>> = {
  question: 'Questions',
  newQuestion: 'Questions',
  view: 'Pages',
  routingRule: 'Routing rules',
  workflow: 'Workflow',
  rubric: 'Rubric',
  door: 'IT domains',
  doorRequirement: 'IT domains',
  documentKinds: 'Document kinds',
  documentKind: 'Document kinds',
  library: 'Import from library',
};

const EDITOR_AREAS = ['question', 'newQuestion', 'view', 'routingRule', 'workflow', 'rubric', 'door', 'doorRequirement', 'documentKinds', 'documentKind', 'library'] as const satisfies readonly EditorArea[];

export function selectionFromParams(p: URLSearchParams): Selection | null {
  const area = p.get('area');
  if (area !== null && (EDITOR_AREAS as readonly string[]).includes(area)) return { area: area as EditorArea, id: p.get('item') ?? undefined };
  return null;
}
/** The entity key (`question:q.name`) the selection stands for. */
export const keyOfSelection = (s: Selection): string =>
  s.area === 'workflow' ? 'workflow' : s.area === 'newQuestion' ? '' : s.area === 'door' ? `doorProfile:${s.id ?? ''}` : s.area === 'documentKinds' || s.area === 'library' ? s.area : `${s.area}:${s.id ?? ''}`;

/** What a lint issue's entity kind is called on screen. The kind itself (an id) is not changed. */
const KIND_LABELS: Record<string, string> = { 'door requirement': 'IT domain requirement', 'door profile': 'IT domain profile' };

/** One lint issue as a sentence: "IT domain requirement “id”: what is wrong". */
export function issueSentence(i: LintIssue): string {
  if (!i.entity) return i.message;
  const kind = KIND_LABELS[i.entity.kind] ?? i.entity.kind;
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} “${i.entity.id}”: ${i.message}`;
}

/** Where the editor shows a lint issue's entity: kinds with no editor of their own go to the nearest area. */
export function selectionForIssue(issue: LintIssue, def: Definition): Selection | null {
  const e = issue.entity;
  if (!e) return null;
  const kind = e.kind.replace(/ (\w)/g, (_m, c: string) => c.toUpperCase());
  switch (kind) {
    case 'question':
      return { area: 'question', id: e.id };
    case 'section': {
      const first = def.questions.find((q) => q.sectionId === e.id);
      return first ? { area: 'question', id: first.id } : null;
    }
    case 'view':
      return { area: 'view', id: e.id };
    case 'routingRule':
    case 'domain':
    case 'routingExample':
      return { area: 'routingRule', id: kind === 'routingRule' ? e.id : def.routing.rules[0]?.domain };
    case 'stage':
    case 'transition':
    case 'workflow':
      return { area: 'workflow' };
    case 'rubric':
      return { area: 'rubric' };
    case 'doorRequirement':
      return { area: 'doorRequirement', id: e.id };
    case 'documentKind':
      return { area: 'documentKind', id: e.id };
    default:
      return null;
  }
}

/** The editor entity of a diff entry, for "Go to it". */
export function selectionForEntry(entry: DiffEntry): Selection | null {
  switch (entry.kind) {
    case 'question':
      return entry.change === 'removed' ? null : { area: 'question', id: entry.id };
    case 'option':
      return { area: 'question', id: entry.parentId };
    case 'view':
      return entry.change === 'removed' ? null : { area: 'view', id: entry.id };
    case 'routingRule':
      return entry.change === 'removed' ? null : { area: 'routingRule', id: entry.id };
    case 'stage':
    case 'transition':
      return { area: 'workflow' };
    case 'rubric':
      return { area: 'rubric' };
    case 'doorRequirement':
      return entry.change === 'removed' ? null : { area: 'doorRequirement', id: entry.id };
    case 'documentKind':
      return entry.change === 'removed' ? null : { area: 'documentKind', id: entry.id };
    case 'doorProfile':
      return entry.change === 'removed' ? null : { area: 'door', id: entry.id };
    default:
      return null;
  }
}

const KIND_NAME: Readonly<Record<DiffEntry['kind'], string>> = {
  section: 'section',
  question: 'question',
  option: 'answer',
  view: 'page',
  domain: 'review domain',
  routingRule: 'routing rule',
  routingExample: 'routing example',
  derivedFact: 'derived fact',
  stage: 'stage',
  transition: 'workflow step',
  rubric: 'rubric',
  aiTask: 'AI task',
  doorRequirement: 'requirement',
  documentKind: 'kind of document',
  doorProfile: 'guidance and contacts',
};

const FIELD_NAME: Readonly<Record<string, string>> = {
  label: 'wording',
  title: 'title',
  shortLabel: 'short name',
  help: 'help text',
  caption: 'note under the question',
  type: 'answer type',
  options: 'answers',
  required: 'whether it is required',
  visibleWhen: 'show or hide rule',
  sectionId: 'section',
  groups: 'source groups',
  pageGroup: 'page group',
  constraints: 'limits',
  questionIds: 'questions',
  layout: 'layout',
  when: 'rule',
  reason: 'reason',
  reasonNotRouted: 'reason when not routed',
  notice: 'notice',
  purpose: 'reason',
  status: 'on or off',
  settings: 'settings',
  contact: 'contact',
  source: 'source',
  viewId: 'page',
  template: 'template',
  documentKindId: 'kind of document',
  minFiles: 'fewest files',
  resultViewId: 'result page',
  allowRecordedElsewhere: 'recording elsewhere',
  system: 'other system',
  formOwner: 'form owner',
  ownerContact: 'form owner contact',
  helpContact: 'form help contact',
  formUrl: 'form link',
  referenceLabel: 'reference name',
  statusOptions: 'statuses',
  completeStatusIds: 'complete statuses',
  carryOver: 'answers to copy',
  description: 'description',
  acceptedExtensions: 'file types',
  templateUrl: 'blank copy link',
  extractor: 'AI reading',
  guidance: 'guidance',
  contacts: 'contacts',
  openQuestions: 'open questions',
};

/** One entry as a plain sentence: `Changed the help text of the question “Is a vendor involved?”`. */
export function entryLabel(entry: DiffEntry, domains?: Definition['domains']): string {
  // Guidance and contacts are named by their IT domain.
  if (entry.kind === 'doorProfile') return `Guidance and contacts of ${domains?.find((d) => d.id === entry.id)?.label ?? entry.id}`;
  return entry.label || entry.id;
}

export function entrySentence(entry: DiffEntry, domains?: Definition['domains']): string {
  const name = KIND_NAME[entry.kind];
  const label = entryLabel(entry, domains);
  if (entry.change === 'added') return `Added the ${name} “${label}”`;
  if (entry.change === 'removed') return `Removed the ${name} “${label}”`;
  // IT-domain items have a name, not wording.
  const isDoorItem = entry.kind === 'doorRequirement' || entry.kind === 'documentKind' || entry.kind === 'doorProfile';
  const fields = (entry.fields ?? []).map((f) => (isDoorItem && f.field === 'label' ? 'name' : (FIELD_NAME[f.field] ?? f.field)));
  return fields.length > 0 ? `Changed the ${fields.join(' and ')} of the ${name} “${label}”` : `Changed the ${name} “${label}”`;
}

/** The entity keys a diff touches, so the navigator can mark what changed. */
export function changedKeys(entries: readonly DiffEntry[]): Set<string> {
  const keys = new Set<string>();
  for (const e of entries) keys.add(`${e.kind === 'option' ? 'question' : e.kind}:${e.kind === 'option' ? (e.parentId ?? '') : e.id}`);
  return keys;
}

export { describeEntityKey };
