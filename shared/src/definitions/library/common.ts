// Shared building blocks for the instrument library (ARCH-door-requirements §4, ADR-D11).
// A library item is a list of DefinitionEdits an Admin imports into a draft. It is not part of published version 1.
import type { DefinitionEdit } from '../edits.ts';
import type { Option, Question, Section, SectionedLayout, View } from '../types.ts';
import type { RequirementSettings } from '../doors.ts';

export interface LibraryItem {
  id: string;
  label: string;
  description: string;
  /** Items whose entities this one refers to. They must be applied first (see `libraryEditsFor`). */
  requires: string[];
  edits: DefinitionEdit[];
}

/** Director's rule "no assumptions": nothing is decided, so a library requirement can never be active. */
export const undecidedSettings = (): RequirementSettings => ({
  responsible: null,
  openIn: null,
  blocks: null,
  appliesWhen: null,
  submitterSees: null,
});

const staffLayout: SectionedLayout = { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers'], density: 'compact', aiEntry: 'none' };

export const doorView = (id: string, title: string, questionIds: string[], contextQuestionIds: string[] = []): View => ({
  id,
  title,
  questionIds,
  ...(contextQuestionIds.length > 0 ? { contextQuestionIds } : {}),
  layout: { ...staffLayout },
});

/** A door question: stored in the door-answers item, never in a request view. */
export const doorQuestion = (q: Omit<Question, 'groups' | 'scope'>): Question => ({ ...q, groups: [], scope: 'door' });

export const opts = (...pairs: [string, string][]): Option[] => pairs.map(([id, label]) => ({ id, label }));

export const addSection = (section: Omit<Section, 'order'>): DefinitionEdit => ({ op: 'add', collection: 'section', item: { ...section, order: 0 } });
export const addQuestion = (item: Question): DefinitionEdit => ({ op: 'add', collection: 'question', item });
export const addView = (item: View): DefinitionEdit => ({ op: 'add', collection: 'view', item });
