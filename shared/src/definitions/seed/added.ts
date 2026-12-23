// Questions that are not in the source PDF: round 1 additions (D-1), the 15 routing facts (D-2),
// the request-for-information answer, and the governance decision (D-4, D-34, D-49).
import type { Question, Section } from '../types.ts';

export const SECTIONS: Section[] = [
  { id: 'basics', title: 'About your idea', order: 1 },
  { id: 'strat', title: 'Strategic & Organizational Alignment', intro: 'Should we pursue this?', order: 2 },
  { id: 'clin', title: 'Clinical & Patient Value', intro: 'Does it improve care?', order: 3 },
  { id: 'fin', title: 'Financial & Value Realization', intro: 'Is it financially viable?', order: 4 },
  { id: 'tech', title: 'Technical Feasibility & Architecture', intro: 'Can we build and scale it?', order: 5 },
  { id: 'risk', title: 'Risk & Complexity Assessment', intro: 'What could go wrong?', order: 6 },
  { id: 'sec', title: 'Security, Compliance & Governance', intro: 'Can we safely deploy it?', order: 7 },
  { id: 'ux', title: 'User Experience & Adoption Potential', intro: 'Will people actually use it?', order: 8 },
  { id: 'ops', title: 'Operational Impact & Sustainability', intro: 'Can we sustain it long-term?', order: 9 },
  {
    id: 'routingFacts',
    title: 'Routing facts',
    intro: 'Short yes/no answers that decide which IT domains review this request.',
    order: 10,
  },
  { id: 'info', title: 'More information', order: 11 },
  { id: 'gov', title: 'Governance decision', order: 12 },
];

/** Round 1 additions. They come first in the global order so later questions may depend on them. */
export const BASICS_QUESTIONS: Question[] = [
  {
    id: 'basics.title',
    sectionId: 'basics',
    label: 'What is a short title for your idea?',
    shortLabel: 'Title',
    help: 'Why we ask: staff find your idea by its title. Example: "Automated discharge reminders".',
    type: 'shortText',
    groups: [1],
    required: true,
    constraints: { maxLength: 120 },
    source: 'Director decision D-1',
  },
  {
    id: 'basics.description',
    sectionId: 'basics',
    label: 'Describe your idea in a few sentences.',
    shortLabel: 'Description',
    help: 'Why we ask: this is the first thing a business analyst reads. Example: "Text patients a reminder the day before their discharge appointment."',
    type: 'longText',
    groups: [1],
    required: true,
    source: 'Director decision D-1',
  },
  {
    id: 'basics.beneficiaries',
    sectionId: 'basics',
    label: 'Who would benefit from this idea?',
    shortLabel: 'Who benefits',
    help: 'Why we ask: it shows who the idea is for. Example: "Patients leaving the hospital, and the nurses who call them."',
    type: 'longText',
    groups: [1],
    required: true,
    source: 'Director decision D-1',
  },
  {
    id: 'basics.usesAI',
    sectionId: 'basics',
    label: 'Do you expect this idea to use artificial intelligence?',
    shortLabel: 'AI',
    help: 'Why we ask: ideas that use AI are reviewed by the AI domain. A best guess is fine; the analyst confirms it.',
    type: 'yesNo',
    groups: [1],
    required: true,
    pageGroup: 'flags',
    source: 'Director decision D-1',
  },
  // D-54: a Yes shows a follow-up directly under its parent, on the same page. Each is required when shown,
  // and its text carries forward as the description of the analyst's matching question.
  {
    id: 'basics.aiPurpose',
    sectionId: 'basics',
    label: 'What would the AI do in this idea?',
    shortLabel: 'AI use',
    help: 'Why we ask: it tells the AI reviewers what the AI would be used for. Example: "It would read incoming referral letters and suggest which clinic each one belongs to."',
    type: 'longText',
    groups: [1],
    required: true,
    visibleWhen: { label: 'AI is expected', isTrue: { answer: 'basics.usesAI' } },
    pageGroup: 'flags',
    source: 'Director decision D-54',
  },
  {
    id: 'basics.involvesPHI',
    sectionId: 'basics',
    label: 'Will this idea involve Protected Health Information (PHI)?',
    shortLabel: 'Patient information',
    help: 'Why we ask: ideas that involve patient data need extra review. A best guess is fine; the analyst confirms it.',
    type: 'yesNo',
    groups: [1],
    required: true,
    pageGroup: 'flags',
    source: 'Director decision D-1',
  },
  {
    id: 'basics.phiDetail',
    sectionId: 'basics',
    label: 'What patient information would it use, and who would see it?',
    shortLabel: 'PHI detail',
    caption: 'Describe the kinds of information only. Do not enter actual patient details.',
    help: 'Why we ask: the reviewers check how patient information would be protected. Example: "Appointment dates and clinic names; only the clinic schedulers would see them."',
    type: 'longText',
    groups: [1],
    required: true,
    visibleWhen: { label: 'Patient information is involved', isTrue: { answer: 'basics.involvesPHI' } },
    pageGroup: 'flags',
    source: 'Director decision D-54',
  },
  {
    id: 'basics.ideaNarrative',
    sectionId: 'basics',
    label: 'Describe your idea in your own words.',
    shortLabel: 'In your words',
    help: "Why we ask: if you write it here, the assistant can suggest answers to the other questions for you to check. Do not include patient details. Example: I want a small robot in each inpatient room that hands out the day's medications. It reads the active medication orders from Epic, reminds the patient when a dose is due, confirms it was taken and tells the nurse if a dose is missed. Today nurses spend much of each shift on medication rounds and doses run late. It would help patients, nurses and pharmacy. It needs AI to recognise pills and doses. It would use kinds of patient information such as the medication list, seen only by the care team. Maria Gomez would be the sponsor.",
    type: 'longText',
    groups: [1],
    source: 'ARCH Workflow (Innovation seed), round 1',
  },
];

const ROUTING_SOURCE = 'IT Domain Routing Rules (1).docx';

const fact = (
  key: string,
  label: string,
  help: string,
  extra: Partial<Question> = {},
): Question => ({
  id: `fact.${key}`,
  sectionId: 'routingFacts',
  label,
  help,
  type: 'yesNo',
  groups: [2],
  required: true,
  source: ROUTING_SOURCE,
  ...extra,
});

/** The 15 routing facts (D-2): 14 yes/no plus estimated hours. */
export const FACT_QUESTIONS: Question[] = [
  fact(
    'existingServiceScope',
    'Is this work within the scope of an existing service?',
    'Why we ask: it decides Security, Compliance and Legal review. Example: "Yes, it is covered by the current patient-messaging service."',
  ),
  fact(
    'selfHosted',
    'Will the solution be self hosted?',
    'Why we ask: it decides Compliance review. Example: "Yes, we run it on our own servers."',
  ),
  fact(
    'hasAgreement',
    'Is there an agreement (contract) involved?',
    'Why we ask: it decides Legal review. Example: "Yes, a vendor contract must be signed."',
  ),
  fact(
    'existingSolution',
    'Is there an existing solution?',
    'Why we ask: it decides Architecture review. Example: "No, nothing in use today does this."',
  ),
  fact(
    'requiresDesign',
    'Does this work require design?',
    'Why we ask: it decides Architecture review. Example: "Yes, a new data flow must be designed."',
  ),
  fact(
    'newNonPublicDataAccess',
    'Will this read or write non-public data beyond any access that already exists?',
    'Why we ask: it decides Data review. Example: "Yes, it reads appointment records that no current tool reads."',
    { carryForward: { from: 'basics.involvesPHI', map: [{ when: true, value: true }] } },
  ),
  fact(
    'isApplication',
    'Is this an application?',
    'Why we ask: it decides Applications review. Example: "Yes, a web app."',
  ),
  fact(
    'hasIntegration',
    'Does this have an integration?',
    'Why we ask: it decides Applications review. Example: "Yes, it connects to the EHR."',
  ),
  fact(
    'featureWorkOnUniversityApps',
    'Is there feature work on university applications?',
    'Why we ask: it decides Applications review. Example: "Yes, a new screen in an existing university app."',
  ),
  fact(
    'newProductInvention',
    'Is this a new product invention?',
    'Why we ask: it is one of the four facts the analyst uses to decide on Innovation review.',
  ),
  fact(
    'healthSystemValue',
    'Does it have health system value?',
    'Why we ask: it is one of the four facts the analyst uses to decide on Innovation review.',
  ),
  fact(
    'externalAndInternal',
    'Is it external and internal?',
    'Why we ask: it is one of the four facts the analyst uses to decide on Innovation review. The rule author has not yet confirmed exactly what this means (open question O-1), so answer as the rule is written.',
  ),
  fact(
    'marketPotential',
    'Does it have market introduction potential?',
    'Why we ask: it is one of the four facts the analyst uses to decide on Innovation review.',
  ),
  fact(
    'usesAI',
    'Is the solution anticipated to use artificial intelligence?',
    'Why we ask: it decides AI review. Example: "Yes, it summarizes notes with a language model."',
    { carryForward: { from: 'basics.usesAI', map: 'identity' } },
  ),
  fact(
    'estimatedHours',
    'What is the estimated number of hours of work?',
    'Why we ask: more than 80 hours brings in Project Management. Example: 120.',
    { type: 'number', constraints: { min: 0, unit: 'hours' } },
  ),
];

export const INFO_QUESTIONS: Question[] = [
  {
    id: 'info.response',
    sectionId: 'info',
    label: 'Your response to the analyst’s request for more information',
    shortLabel: 'Your response',
    help: 'Why we ask: the analyst needs more detail before continuing. Answer in your own words. Do not include patient details.',
    type: 'longText',
    groups: [],
    required: true,
    source: 'ARCH Workflow (Innovation seed), infoResponse',
  },
];

export const GOVERNANCE_QUESTIONS: Question[] = [
  {
    id: 'gov.body',
    sectionId: 'gov',
    label: 'Which governance body decided?',
    type: 'singleChoice',
    options: [
      { id: 'dec', label: 'DEC' },
      { id: 'eac', label: 'EAC' },
      { id: 'tisg', label: 'TISG' },
      { id: 'aac', label: 'AAC' },
      { id: 'dg', label: 'DG' },
    ],
    groups: [],
    required: true,
    source: 'Director decision D-4',
  },
  {
    id: 'gov.decision',
    sectionId: 'gov',
    label: 'What was the decision?',
    // The meaning of the two outcomes that are not obvious, always in view under the choices (D-90).
    caption: 'Deferred means it will be looked at later, or kept in the backlog. Needs further investigation means the governance body wants more facts before it decides.',
    type: 'singleChoice',
    // Four outcomes, in this order (D-90). All four end the request at "Decided"; no outcome asks for more text.
    options: [
      { id: 'approved', label: 'Approved' },
      { id: 'declined', label: 'Declined' },
      { id: 'deferred', label: 'Deferred' },
      { id: 'furtherInvestigation', label: 'Needs further investigation' },
    ],
    groups: [],
    required: true,
    source: 'Director decisions D-34 and D-90',
  },
  {
    id: 'gov.date',
    sectionId: 'gov',
    label: 'When was the decision made?',
    type: 'date',
    groups: [],
    required: true,
    source: 'REQ In scope: governance decision recorded',
  },
];
