/**
 * A small definition that exercises all 13 field types, a conditional question, a carried-forward
 * question and both layouts. For tests and the Gallery fallback; the real question bank is the seed
 * in shared/definitions/seed.
 */
import type { FieldType, Question, View } from '@intake/shared/definitions/types';
import type { FormDefinition } from './types.ts';

const q = (id: string, type: FieldType, label: string, rest: Partial<Question> = {}): Question => ({
  id,
  sectionId: 's1',
  label,
  help: `We ask about "${label}" so the right people see your idea. For example: a short, plain answer.`,
  type,
  groups: [1],
  ...rest,
});

export const DEMO_QUESTIONS: Question[] = [
  q('q.title', 'shortText', 'What is a short title for your idea?', { required: true, pageGroup: 'basics' }),
  q('q.nick', 'shortText', 'Does it have a nickname?'),
  q('q.story', 'longText', 'Tell us the story.', { pageGroup: 'basics' }),
  q('q.hours', 'number', 'How many hours would a pilot take?', { sectionId: 's2', constraints: { min: 0, max: 1000, unit: 'hours' } }),
  q('q.cost', 'money', 'What is the expected cost?', { sectionId: 's2', constraints: { min: 0 } }),
  q('q.budget', 'moneyRange', 'What range do you expect the cost to fall in?', { sectionId: 's2' }),
  q('q.indicators', 'table', 'Which indicators will show it worked?', {
    sectionId: 's2',
    columns: [
      { id: 'indicator', label: 'Indicator', type: 'shortText', maxLength: 120 },
      { id: 'target', label: 'Target', type: 'number' },
      { id: 'how', label: 'How it is measured', type: 'longText' },
    ],
    constraints: { maxRows: 4 },
  }),
  q('q.start', 'date', 'When would you like to start?', { sectionId: 's2' }),
  q('q.kind', 'singleChoice', 'What kind of idea is it?', {
    sectionId: 's2',
    options: [
      { id: 'process', label: 'A process change' },
      { id: 'tool', label: 'A new tool' },
      { id: 'research', label: 'Research' },
    ],
  }),
  q('q.tags', 'multiChoice', 'Which areas does it touch?', {
    sectionId: 's2',
    options: [
      { id: 'clinical', label: 'Clinical care' },
      { id: 'billing', label: 'Billing' },
      { id: 'other', label: 'Something else', allowsOtherText: true },
    ],
  }),
  q('q.usesAI', 'yesNo', 'Does this idea use AI?', { required: true, pageGroup: 'flags' }),
  q('q.aiDetail', 'longText', 'Which AI tool would it use?', {
    visibleWhen: { label: 'you said the idea uses AI', isTrue: { answer: 'q.usesAI' } },
  }),
  q('q.hasPilot', 'yesNo', 'Has a pilot already run?', { pageGroup: 'flags' }),
  q('q.phi', 'yesNoDescribe', 'Does the idea involve patient information?', {
    carryForward: { from: 'q.usesAI', map: 'toYesNoDescribe' },
  }),
  q('q.context', 'shortText', 'Where did the idea start?'),
  q('q.sponsor', 'person', 'Who is the executive sponsor?', { sectionId: 's2', required: true }),
  // The approved-sponsor type, in no view: the Gallery shows it with a sample list, and tests supply their own source.
  q('q.approved', 'approvedSponsor', 'Which approved sponsor backs this idea?', { sectionId: 's2' }),
  q('q.owner', 'person', 'Who owns day-to-day work?', { sectionId: 's2' }),
];

const ids = (...list: string[]): string[] => list;

/** Questions with no required marker: safe to walk through a `paged` view without answering. */
export const OPTIONAL_IDS = ids('q.nick', 'q.story', 'q.hours', 'q.cost', 'q.start', 'q.kind', 'q.tags', 'q.hasPilot', 'q.phi', 'q.owner', 'q.budget', 'q.indicators');

export const DEMO_VIEWS: View[] = [
  {
    id: 'paged',
    title: 'Your idea',
    questionIds: ids('q.title', 'q.story', 'q.usesAI', 'q.aiDetail', 'q.hasPilot', 'q.phi', 'q.sponsor'),
    layout: { kind: 'paged', chunkBy: 'pageGroup', outline: 'stepLabel', aiEntry: 'none' },
  },
  {
    id: 'pagedSingles',
    title: 'Your idea, one question at a time',
    questionIds: ids('q.title', 'q.usesAI', 'q.aiDetail', 'q.sponsor'),
    layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' },
  },
  { id: 'earlier', title: 'Earlier round', questionIds: ids('q.context'), layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } },
  {
    id: 'sectioned',
    title: 'Qualify the idea',
    questionIds: ids('q.title', 'q.nick', 'q.story', 'q.hours', 'q.cost', 'q.start', 'q.kind', 'q.tags', 'q.usesAI', 'q.aiDetail', 'q.hasPilot', 'q.phi', 'q.sponsor', 'q.owner', 'q.budget', 'q.indicators'),
    contextViewIds: ['earlier'],
    layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers'], density: 'compact', aiEntry: 'none' },
  },
  // The same optional questions in both layouts: the control for each type must match.
  {
    id: 'optionalPaged',
    title: 'Optional, paged',
    questionIds: OPTIONAL_IDS,
    layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' },
  },
  {
    id: 'optionalSectioned',
    title: 'Optional, sectioned',
    questionIds: OPTIONAL_IDS,
    layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: [], density: 'comfortable', aiEntry: 'none' },
  },
];

export const DEMO_DEFINITION: FormDefinition = {
  sections: [
    { id: 's1', title: 'About the idea', order: 1 },
    { id: 's2', title: 'People, money and timing', order: 2, intro: 'Rough numbers are fine.' },
  ],
  questions: DEMO_QUESTIONS,
  views: DEMO_VIEWS,
};
