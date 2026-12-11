// Library item `edw-intake` (ARCH §4.1). Wording is from `EDW Intake.pdf`; answer types, options and the show/hide rules are
// PROPOSALS (the PDF gives none; open question O-21), to be reviewed by the EDW owners before a requirement is activated.
import { addQuestion, addSection, addView, doorQuestion, doorView, opts, undecidedSettings, type LibraryItem } from './common.ts';
import type { DefinitionEdit } from '../edits.ts';
import type { Condition } from '../types.ts';

export const EDW_SECTION_ID = 'doorData';
export const EDW_VIEW_ID = 'doorEdwIntake';
export const EDW_REQUIREMENT_ID = 'data.edwIntake';

/** The three earlier answers that have the same meaning as an EDW question. They are shown, not asked again. */
export const EDW_CONTEXT_QUESTION_IDS = ['strat.problem', 'fact.usesAI', 'tech.infrastructure'];

const SOURCE = 'EDW Intake.pdf';
const q = (id: string, label: string, type: 'yesNo' | 'longText' | 'shortText', visibleWhen?: Condition) =>
  addQuestion(doorQuestion({ id, sectionId: EDW_SECTION_ID, label, type, source: SOURCE, ...(visibleWhen ? { visibleWhen } : {}) }));

const whenNeedsData: Condition = { label: 'You need data', isTrue: { answer: 'door.needsData' } };
const whenResearch: Condition = { label: 'The request is related to research or a grant', isTrue: { answer: 'door.researchOrGrant' } };

/** PDF order. Rows 1 and 13 of the PDF (the problem, the AI component) are context, not questions. */
export const EDW_VIEW_QUESTION_IDS = [
  'door.inScope',
  'door.usersSupported',
  'door.customerLocation',
  'door.needsData',
  'door.needsUHealthData',
  'door.dataSources',
  'door.accessDuration',
  'door.historicalData',
  'door.dataPurpose',
  'door.deliverInEpic',
  'door.realTime',
  'door.researchOrGrant',
  'door.irbApproved',
  'door.thirdPartySharing',
  'door.dataLocation',
  'door.retainForRetirement',
];

const edits: DefinitionEdit[] = [
  addSection({ id: EDW_SECTION_ID, title: 'Data intake' }),
  addQuestion(
    doorQuestion({
      id: 'door.customerLocation',
      sectionId: EDW_SECTION_ID,
      label: 'Is the customer internal or external to UHealth?',
      type: 'singleChoice',
      options: opts(['internal', 'Internal'], ['external', 'External'], ['both', 'Both']),
      source: SOURCE,
    }),
  ),
  q('door.needsData', 'Do you need data?', 'yesNo'),
  q('door.needsUHealthData', 'Do you need UHealth data?', 'yesNo', whenNeedsData),
  addQuestion(
    doorQuestion({
      id: 'door.dataSources',
      sectionId: EDW_SECTION_ID,
      label: 'What is the source of the data?',
      type: 'multiChoice',
      options: [
        { id: 'epic', label: 'Epic' },
        { id: 'pacs', label: 'PACS' },
        { id: 'externalVendor', label: 'External vendor' },
        { id: 'other', label: 'Other', allowsOtherText: true },
      ],
      visibleWhen: whenNeedsData,
      source: SOURCE,
    }),
  ),
  q('door.accessDuration', 'How long will you need access to the data?', 'shortText', whenNeedsData),
  q('door.historicalData', 'Will you need access to historical data?', 'yesNo', whenNeedsData),
  addQuestion(
    doorQuestion({
      id: 'door.dataPurpose',
      sectionId: EDW_SECTION_ID,
      label: 'What are you looking to accomplish with the data?',
      type: 'multiChoice',
      options: opts(['report', 'Ongoing report or dashboard'], ['oneTime', 'One-time request'], ['analytics', 'Analytics or predictive analytics'], ['customApp', 'Custom application']),
      source: SOURCE,
    }),
  ),
  q('door.deliverInEpic', 'Does the solution need to be delivered within Epic?', 'yesNo'),
  q('door.realTime', 'Do you require a real-time data solution (e.g., FHIR)?', 'yesNo'),
  q('door.researchOrGrant', 'Is this request related to research or an upcoming grant?', 'yesNo'),
  q('door.irbApproved', 'Do you have an approved IRB?', 'yesNo', whenResearch),
  q('door.thirdPartySharing', 'Will data be shared with a third party?', 'yesNo'),
  q('door.dataLocation', 'Where will the data be stored, accessed, or processed?', 'longText'),
  q('door.retainForRetirement', 'Are you retiring an existing system and need to retain data for compliance or regulatory purposes?', 'yesNo'),
  addView(doorView(EDW_VIEW_ID, 'EDW intake', EDW_VIEW_QUESTION_IDS, EDW_CONTEXT_QUESTION_IDS)),
  {
    op: 'add',
    collection: 'doorRequirement',
    item: {
      kind: 'questions',
      id: EDW_REQUIREMENT_ID,
      domain: 'data',
      label: 'EDW intake questions',
      purpose: 'Short questions that tell the Data team which team or process should engage with the requester, without detailed requirements gathering.',
      status: 'inactive',
      settings: undecidedSettings(),
      contact: null,
      source: SOURCE,
      openQuestions: ['O-20', 'O-21'],
      viewId: EDW_VIEW_ID,
    },
  },
];

export const EDW_INTAKE: LibraryItem = {
  id: 'edw-intake',
  label: 'EDW intake questions',
  description: 'The 18 EDW intake questions: 16 asked, and 2 shown as earlier answers (the problem and the AI component) plus the infrastructure answer as context for where data is stored.',
  requires: ['door-shared'],
  edits,
};
