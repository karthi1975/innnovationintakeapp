/**
 * What each editable field is called on the screen, in one place: the conflict bar names a waiting change by these
 * words, never by the name in the code. A field that is not listed is "another setting".
 */
import type { DefinitionEdit } from '@intake/shared/definitions/edits';

const NAMES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  question: {
    label: 'Question',
    shortLabel: 'Short name',
    type: 'Answer type',
    options: 'Answers to choose from',
    columns: 'Table columns',
    constraints: 'Limits on the answer',
    required: 'Must it be answered?',
    help: 'Why we ask, and an example',
    caption: 'Note under the question',
    sectionId: 'Section',
    groups: 'Source groups',
    scope: 'Where is it answered?',
    aiExcluded: 'AI must never read the answer',
    visibleWhen: 'Show or hide rule',
    pageGroup: 'What shares a screen',
  },
  section: { title: 'Section title', intro: 'Introduction' },
  view: { title: 'Page title', layout: 'How the page is laid out', contextViewIds: 'What shares a screen' },
  routingRule: { notice: 'What the analyst is told', when: 'Routing rule', reason: 'Reason shown when it is routed', reasonNotRouted: 'Reason shown when it is not routed' },
  doorProfile: { guidance: 'Guidance', contacts: 'Contacts' },
  documentKind: { label: 'Name of the kind of document', description: 'What it is', acceptedExtensions: 'Accepted file types', templateUrl: 'Template link', extractor: 'May AI read it?', contact: 'Contact for this document' },
  doorRequirement: {
    label: 'Name of the requirement',
    purpose: 'Why this IT domain needs it',
    status: 'Active or inactive',
    contact: 'Contact for this requirement',
    settings: 'Settings of the requirement',
    allowRecordedElsewhere: 'Recording where a document is kept',
    viewId: 'Page of questions',
    documentKindId: 'Kind of document',
    minFiles: 'Least number of files',
    resultViewId: 'Page for the result',
    system: 'The other system',
    formOwner: 'Office that owns the form',
    ownerContact: 'Form owner contact',
    helpContact: 'Form help contact',
    formUrl: 'Link to the form',
    referenceLabel: 'What the reference is called',
    statusOptions: 'Statuses',
    completeStatusIds: 'Statuses that finish it',
    carryOver: 'Answers carried over',
    template: 'Template',
  },
};
const OTHER = 'another setting';

export interface Shown {
  /** The name on the screen. */
  name: string;
  /** The words typed, when it is text. */
  words?: string;
  emptied?: boolean;
}

const clip = (w: string): string => (w.length > 90 ? `${w.slice(0, 90)}…` : w);

/** The changes inside one edit, each by its name on the screen. */
export function shownChanges(e: DefinitionEdit): Shown[] {
  if (e.op === 'update') {
    const names = NAMES[e.collection] ?? {};
    const set = Object.entries((e.set ?? {}) as Record<string, unknown>).map<Shown>(([k, v]) => ({ name: names[k] ?? OTHER, ...(typeof v === 'string' && v !== '' ? { words: clip(v) } : {}) }));
    const cleared = (e.clear ?? []).map<Shown>((k) => ({ name: names[k] ?? OTHER, emptied: true }));
    const all = [...set, ...cleared];
    return all.length > 0 ? all : [{ name: OTHER }];
  }
  if (e.op === 'setVisibleWhen') return [{ name: NAMES.question!.visibleWhen! }];
  if (e.op === 'setRequired') return [{ name: NAMES.question!.required! }];
  if (e.op === 'remove') return [{ name: 'Removing it' }];
  if (e.op === 'move') return [{ name: 'Its place in the list' }];
  if (e.op === 'add') return [{ name: 'Adding it' }];
  return [{ name: OTHER }];
}

/** "Your 2 changes were not saved: Short name (“Cost”), Why we ask, and an example (emptied)." With `still`, for changes that were told before: "are still waiting". */
export function waitingSentence(edits: readonly DefinitionEdit[], still = false): string {
  const all = edits.flatMap(shownChanges);
  const list = all.map((c) => (c.words !== undefined ? `${c.name} (“${c.words}”)` : c.emptied ? `${c.name} (emptied)` : c.name)).join(', ');
  const [one, many] = still ? ['is still waiting', 'are still waiting'] : ['was not saved', 'were not saved'];
  return `${all.length === 1 ? `Your change ${one}` : `Your ${all.length} changes ${many}`}: ${list}${list.endsWith('?') ? '' : '.'}`;
}
