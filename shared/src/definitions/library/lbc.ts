// Library items `lbc-fields` (ARCH §4.1) and `lbc-document` (ARCH §4.2). Wording is from the UUH Lean Business Case template.
// Which section maps to which earlier answer is a PROPOSAL for the Portfolio team (R-D9), to be reviewed before activation.
import { addQuestion, addSection, addView, doorQuestion, doorView, undecidedSettings, type LibraryItem } from './common.ts';
import type { DefinitionEdit } from '../edits.ts';
import type { TemplateSection } from '../doors.ts';
import type { Question } from '../types.ts';

export const LBC_SECTION_ID = 'doorPortfolio';
export const LBC_VIEW_ID = 'doorLbcFields';
export const LBC_FIELDS_REQUIREMENT_ID = 'applications.lbcFields';
export const LBC_DOCUMENT_REQUIREMENT_ID = 'applications.lbcDocument';
const SOURCE = 'UUH Lean-Business-Case w Example_20251210.pdf';

/** Earlier answers the template already holds. Shown as context, not asked again. */
export const LBC_CONTEXT_QUESTION_IDS = [
  'basics.description',
  'strat.problem',
  'basics.beneficiaries',
  'fin.capex',
  'fin.opex',
  'fin.savings',
  'fin.revenue',
  'fin.roi',
  'fin.alternatives',
  'ops.reliability',
  'tech.scalability',
];

const lq = (q: Omit<Question, 'groups' | 'scope' | 'sectionId' | 'source'>) => doorQuestion({ ...q, sectionId: LBC_SECTION_ID, source: SOURCE });

/** The questions the Lean Business Case adds, in template order. `door.inScope` comes from `door-shared`. */
export const LBC_QUESTIONS: Question[] = [
  lq({ id: 'lbc.owners', label: 'Who is the project owner? Is someone from IT assisting? If so, list both names.', type: 'longText', aiExcluded: true }),
  lq({ id: 'lbc.stakeholders', label: 'Who are the key stakeholders? (people, not departments)', type: 'longText', aiExcluded: true, help: 'List the people who take part in collaborative sessions and help throughout the project. Do not list departments.' }),
  lq({ id: 'lbc.hypothesis', label: 'We believe … will …, and we will know this is true when …', type: 'longText', help: 'Project description as a hypothesis: what you will build, the outcome you expect, and how you will know it is true.' }),
  lq({ id: 'lbc.outcomeHypothesis', label: 'What is the business outcome hypothesis?', type: 'longText', help: 'The lagging indicator of overall success, and what it leads to.' }),
  lq({
    id: 'lbc.leadingIndicators',
    label: 'What are the leading indicators?',
    type: 'table',
    columns: [
      { id: 'indicator', label: 'Indicator', type: 'shortText' },
      { id: 'description', label: 'Description', type: 'longText' },
      { id: 'whyItPredicts', label: 'Why it predicts the outcome', type: 'longText' },
      { id: 'target', label: 'Measurement target', type: 'shortText' },
    ],
    constraints: { maxRows: 6 },
  }),
  lq({ id: 'door.outOfScope', label: 'What is out of scope?', type: 'longText' }),
  lq({ id: 'lbc.mvpFeatures', label: 'What are the Minimum Viable Product (MVP) features?', type: 'longText' }),
  lq({ id: 'lbc.additionalFeatures', label: 'What additional features could come later?', type: 'longText' }),
  lq({ id: 'lbc.mvpCost', label: 'What investment is requested to fund the MVP?', type: 'moneyRange', help: 'The MVP cost: average cost per feature times the number of MVP features, plus any vendor costs.' }),
  lq({ id: 'lbc.sequencing', label: 'Sequencing and dependencies', type: 'longText', help: 'Describe any constraints on the order of features, and any dependencies on other projects or solutions.' }),
  lq({ id: 'lbc.notes', label: 'Other notes and comments', type: 'longText' }),
];

/** View order follows the template: the shared `door.inScope` comes right before `door.outOfScope`. */
export const LBC_VIEW_QUESTION_IDS = [
  'lbc.owners',
  'lbc.stakeholders',
  'lbc.hypothesis',
  'lbc.outcomeHypothesis',
  'lbc.leadingIndicators',
  'door.inScope',
  'door.outOfScope',
  'lbc.mvpFeatures',
  'lbc.additionalFeatures',
  'lbc.mvpCost',
  'lbc.sequencing',
  'lbc.notes',
];

const fieldEdits: DefinitionEdit[] = [
  addSection({ id: LBC_SECTION_ID, title: 'Lean Business Case' }),
  ...LBC_QUESTIONS.map(addQuestion),
  addView(doorView(LBC_VIEW_ID, 'Lean Business Case', LBC_VIEW_QUESTION_IDS, LBC_CONTEXT_QUESTION_IDS)),
  {
    op: 'add',
    collection: 'doorRequirement',
    item: {
      kind: 'questions',
      id: LBC_FIELDS_REQUIREMENT_ID,
      domain: 'applications',
      label: 'Lean Business Case questions',
      purpose: 'The Lean Business Case fields that earlier answers do not already cover, so the case can be put together for the governance body.',
      status: 'inactive',
      settings: undecidedSettings(),
      contact: null,
      source: SOURCE,
      openQuestions: ['O-24'],
      viewId: LBC_VIEW_ID,
    },
  },
];

export const LBC_FIELDS: LibraryItem = {
  id: 'lbc-fields',
  label: 'Lean Business Case questions',
  description: 'The Lean Business Case fields that are not already asked. Import as an IT domain requirement (IT domain questions) or as round 2 content (request questions).',
  requires: ['door-shared'],
  edits: fieldEdits,
};

// ── the produced document ──

const section = (id: string, heading: string, sources: TemplateSection['sources'], group?: string): TemplateSection => ({ id, heading, ...(group ? { group } : {}), sources });
const answer = (...ids: string[]): TemplateSection['sources'] => ids.map((id) => ({ answer: id, ...(ids.length > 1 ? { showLabel: true } : {}) }));

/** ARCH §4.2 mapping, in order. */
export const LBC_TEMPLATE_SECTIONS: TemplateSection[] = [
  section('funnelEntryDate', 'Funnel entry date', [{ system: 'submittedAt' }]),
  section('owners', 'Project owners', answer('lbc.owners')),
  section('stakeholders', 'Key stakeholders', answer('lbc.stakeholders')),
  section('description', 'Project description', answer('lbc.hypothesis')),
  section('outcomeHypothesis', 'Business outcome hypothesis', answer('lbc.outcomeHypothesis')),
  section('leadingIndicators', 'Leading indicators', answer('lbc.leadingIndicators')),
  section('inScope', 'In scope', answer('door.inScope')),
  section('outOfScope', 'Out of scope', answer('door.outOfScope')),
  section('nonfunctional', 'Nonfunctional requirements', answer('ops.reliability', 'tech.scalability')),
  section('mvpFeatures', 'MVP features', answer('lbc.mvpFeatures')),
  section('additionalFeatures', 'Additional potential features', answer('lbc.additionalFeatures')),
  section('analysisSummary', 'Analysis summary', [{ committeeSummary: true }]),
  section('goNoGo', 'Go / No-Go', [{ governance: true }]),
  section('customersAffected', 'Customers affected', answer('basics.beneficiaries'), 'Solution analysis'),
  section('impactSolutions', 'Impact on solutions, programs and services', answer('tech.integrations', 'tech.archAlignment', 'strat.areas'), 'Solution analysis'),
  section('impactOperations', 'Impact on operations', answer('ops.support', 'ops.maintenance', 'ops.ownership'), 'Solution analysis'),
  section('mvpCost', 'MVP cost', answer('lbc.mvpCost'), 'Forecasted costs'),
  section('implementationCost', 'Estimated implementation cost', answer('fin.capex', 'fin.opex'), 'Forecasted costs'),
  section('forecastedReturns', 'Forecasted returns', answer('fin.savings', 'fin.revenue', 'fin.roi'), 'Forecasted returns'),
  section('buildStrategy', 'In-house or outsourced', answer('fin.alternatives'), 'Build strategy'),
  section('sequencing', 'Sequencing and dependencies', answer('lbc.sequencing'), 'Build strategy'),
  section('attachments', 'Attachments', [{ system: 'attachments' }], 'Additional supporting data'),
  section('notes', 'Other notes', answer('lbc.notes'), 'Additional supporting data'),
];

export const LBC_DOCUMENT: LibraryItem = {
  id: 'lbc-document',
  label: 'Lean Business Case document',
  description: 'The Lean Business Case put together from answers already given, issued as versions for the governance body.',
  requires: ['lbc-fields'],
  edits: [
    {
      op: 'add',
      collection: 'doorRequirement',
      item: {
        kind: 'producedDocument',
        id: LBC_DOCUMENT_REQUIREMENT_ID,
        domain: 'applications',
        label: 'Lean Business Case document',
        purpose: 'The governance body reviews the Lean Business Case. This builds it from the answers already given and keeps each issued version.',
        status: 'inactive',
        settings: undecidedSettings(),
        contact: null,
        source: SOURCE,
        openQuestions: ['O-24'],
        template: { titlePattern: 'Lean Business Case for {title}', sections: LBC_TEMPLATE_SECTIONS },
      },
    },
  ],
};
