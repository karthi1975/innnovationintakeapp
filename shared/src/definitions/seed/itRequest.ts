// The IT request definition, version 1 (ARCH-intelligent-routing §2, §3, §4.1, §7.2): the single front door. The requester
// answers Part A (the request) and Part B (routing questions, each Yes / No / Unsure); the rules route the request to the IT
// domains at once, and each routed domain answers its own short question set. Plain JSON data, like every definition.
// No AI task is configured in this slice (§3.8 step 7, R0).
import type { Condition, Definition, Option, Question, Section, Stage, Transition, View, WorkflowDefinition } from '../types.ts';
import { GOVERNANCE_QUESTIONS } from './added.ts';
import { IT_REQUEST_TYPE_ID } from './catalog.ts';
import { DOOR_QUESTIONS, DOOR_REQUIREMENTS, DOOR_VIEWS, doorSections } from './itRequestDomainSets.ts';
import { IT_REQUEST_ROUTING, ROUTE } from './itRequestRouting.ts';
import { DOMAINS } from './routing.ts';
import { GOVERNANCE_VIEW_ID, INFO_RESPONSE_VIEW_ID, ROUND1_VIEW_ID } from './views.ts';
import { domainWorkflow } from './workflow.ts';

const SOURCE = 'Intake Tool Routing Requirements.docx';
const UNSURE_NOTE = 'Choose Unsure if you do not know. A specialist will check.';

const YES_NO_UNSURE: Option[] = [
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
  { id: 'unsure', label: 'Unsure' },
];

const whenYesOrUnsure = (id: string, label: string): Condition => ({ label, in: [{ answer: id }, ['yes', 'unsure']] });

// ── sections ──

const partASection: Section = { id: 'basics', title: 'About the request', order: 1 };
const ROUTE_SECTIONS: Section[] = [
  { id: 'routeServices', title: 'What the work involves: services and agreements', order: 2 },
  { id: 'routeDesign', title: 'What the work involves: design, data and applications', order: 3 },
  { id: 'routeNew', title: 'What the work involves: new products, AI and effort', order: 4 },
];
const INFO_SECTION: Section = { id: 'info', title: 'More information', order: 5 };
const GOV_SECTION: Section = { id: 'gov', title: 'Governance decision', order: 6 };

const SECTIONS_OUT: Section[] = [
  partASection,
  ...ROUTE_SECTIONS,
  INFO_SECTION,
  GOV_SECTION,
  ...doorSections().map((s, i): Section => ({ ...s, order: 7 + i })),
];

// ── Part A (§4.1) and Part B (§3.1) ──

const choice = (id: string, sectionId: string, pageGroup: string, q: Pick<Question, 'label' | 'shortLabel' | 'caption' | 'help'> & Partial<Question>): Question => ({
  id,
  sectionId,
  type: 'singleChoice',
  options: YES_NO_UNSURE,
  groups: [],
  required: true,
  pageGroup,
  source: SOURCE,
  ...q,
});

const PART_A_AND_B: Question[] = [
  {
    id: 'basics.title',
    sectionId: 'basics',
    label: 'What is the name of your request?',
    shortLabel: 'Name of the request',
    help: 'Why we ask: people find your request by its name. Example: "Visitor badge printers for clinic check-in".',
    type: 'shortText',
    groups: [],
    required: true,
    constraints: { maxLength: 120 },
    pageGroup: 'aboutRequest',
    source: SOURCE,
  },
  {
    id: 'strat.sponsor',
    sectionId: 'basics',
    label: 'Business owner',
    shortLabel: 'Business owner',
    help: 'Why we ask: the intake team needs a named person who owns the request and can speak for it. Example: the director of your unit. Choose them from the list of approved sponsors. If they are not on it, contact the intake team to have them added.',
    type: 'approvedSponsor',
    groups: [],
    required: true,
    pageGroup: 'aboutRequest',
    source: 'ARCH-intelligent-routing §4.1 (D-69 (1): the approved sponsor)',
  },
  {
    id: 'strat.problem',
    sectionId: 'basics',
    label: 'What business problem are you trying to solve?',
    shortLabel: 'Business problem',
    help: 'Why we ask: reviewers start from the problem, not the solution. Example: "Visitors wait in line at the front desk to get a badge, and the desk falls behind at shift change."',
    type: 'longText',
    groups: [],
    required: true,
    pageGroup: 'aboutRequest',
    source: SOURCE,
  },
  {
    id: 'basics.beneficiaries',
    sectionId: 'basics',
    label: 'Who will use or benefit from the solution?',
    shortLabel: 'Who benefits',
    help: 'Why we ask: it shows who the request is for. Example: "Visitors and front desk staff in our clinics."',
    type: 'longText',
    groups: [],
    required: true,
    pageGroup: 'aboutOutcome',
    source: SOURCE,
  },
  {
    id: 'basics.expectedOutcome',
    sectionId: 'basics',
    label: 'What outcome do you expect?',
    shortLabel: 'Expected outcome',
    help: 'Why we ask: reviewers weigh the request against the result you want. Example: "Visitors get a badge in under a minute."',
    type: 'longText',
    groups: [],
    required: true,
    pageGroup: 'aboutOutcome',
    source: SOURCE,
  },
  {
    id: 'basics.successMeasure',
    sectionId: 'basics',
    label: 'How will you know the project is successful?',
    shortLabel: 'How you will know',
    help: 'Why we ask: it gives the team something to check the result against. Example: "Average check-in time falls from five minutes to one."',
    type: 'longText',
    groups: [],
    required: true,
    pageGroup: 'aboutOutcome',
    source: SOURCE,
  },
  {
    id: 'basics.neededBy',
    sectionId: 'basics',
    label: 'When is the solution needed?',
    shortLabel: 'When it is needed',
    caption: 'A date or a time frame. You can leave this blank.',
    help: 'Why we ask: it helps the teams plan their time. Example: "By the end of March" or "No fixed date".',
    type: 'shortText',
    groups: [],
    pageGroup: 'aboutOutcome',
    constraints: { maxLength: 120 },
    source: SOURCE,
  },
  {
    id: 'basics.ideaNarrative',
    sectionId: 'basics',
    label: 'Anything else the reviewers should know?',
    shortLabel: 'Anything else',
    help: 'You do not have to fill this in. Add anything the questions above did not cover. Do not include patient details.',
    type: 'longText',
    groups: [],
    pageGroup: 'aboutOutcome',
    source: 'ARCH-intelligent-routing §4.1',
  },
  // ── Part B, page 1: services and agreements ──
  choice(ROUTE.existingService, 'routeServices', 'services', {
    label: 'Can this request be completed entirely through an existing, approved IT service without changing the service?',
    shortLabel: 'Existing IT service',
    help: `Why we ask: work that needs a change to an existing service, or no existing service, gets a security review.`,
  }),
  choice(ROUTE.universityHosted, 'routeServices', 'services', {
    label: 'Will the solution be hosted or operated by the University or University of Utah Health?',
    shortLabel: 'Hosted by the University',
    caption: 'Examples: university servers, cloud subscriptions, virtual machines, containers, or data centers.',
    help: `Why we ask: hosting by the University brings a compliance review.`,
    visibleWhen: { label: 'The request may not be entirely within an existing service', in: [{ answer: ROUTE.existingService }, ['no', 'unsure']] },
  }),
  choice(ROUTE.agreement, 'routeServices', 'services', {
    label: 'Will this request require a new or changed agreement?',
    shortLabel: 'New or changed agreement',
    caption: 'Examples: contract, license, subscription, terms of use, data-use agreement, business associate agreement, or memorandum of understanding.',
    help: `Why we ask: agreements are reviewed by Legal.`,
    // Cue phrases are copied word for word from the caption above, and none is a single word (D-75) (ARCH-ai-assistance §2.2).
    cues: { phrases: ['terms of use', 'data-use agreement', 'business associate agreement', 'memorandum of understanding'], suggests: 'yes' },
  }),
  choice(ROUTE.agreementOutsideScope, 'routeServices', 'services', {
    label: 'Is the request outside the scope of an existing, approved IT service?',
    shortLabel: 'Outside existing service',
    help: `Why we ask: an agreement that stays inside an existing service is already covered.`,
    visibleWhen: whenYesOrUnsure(ROUTE.agreement, 'A new or changed agreement may be needed'),
  }),
  // ── Part B, page 2: design, data and applications ──
  choice(ROUTE.newDesign, 'routeDesign', 'design', {
    label: 'Does this request require a new solution or a new technical design?',
    shortLabel: 'New solution or design',
    caption: 'Examples: selecting technology, designing infrastructure, or creating a new way for systems to work together.',
    help: `Why we ask: new designs are reviewed by Architecture.`,
  }),
  choice(ROUTE.nonPublicData, 'routeDesign', 'design', {
    label: 'Will the solution read, create, change, transfer, or store nonpublic data in a new way?',
    shortLabel: 'Nonpublic data',
    caption: 'Examples: patient, employee, student, financial, research, or confidential business data.',
    help: `Why we ask: nonpublic data is reviewed by the Data team.`,
    // Two-word phrases made from the caption's own words (D-75): a single word such as "student" fires too often.
    cues: {
      phrases: ['patient data', 'employee data', 'student data', 'financial data', 'research data', 'confidential business data'],
      suggests: 'yes',
    },
  }),
  choice('basics.involvesPHI', 'routeDesign', 'design', {
    label: 'Will it use patient health information or other personal information about people?',
    shortLabel: 'Personal information',
    caption: 'Examples: patient records, names with dates of birth, home addresses, phone numbers, staff or student ID numbers.',
    help: 'Why we ask: patient and personal information is always reviewed by Data, Security and Compliance.',
    visibleWhen: whenYesOrUnsure(ROUTE.nonPublicData, 'Nonpublic data may be used'),
    source: 'ARCH-ai-routing-adds §2A.2 (D-80)',
  }),
  choice(ROUTE.outsideParty, 'routeDesign', 'design', {
    label: 'Will anyone outside the University hold, host, process or receive this information?',
    shortLabel: 'Outside party',
    caption: "Examples: a vendor's cloud service, a contractor, another hospital, a research partner.",
    help: 'Why we ask: sharing it outside the University is also reviewed by Legal.',
    visibleWhen: whenYesOrUnsure('basics.involvesPHI', 'Patient or personal information may be used'),
    source: 'ARCH-ai-routing-adds §2A.2 (D-80)',
  }),
  {
    id: 'basics.phiDetail',
    sectionId: 'routeDesign',
    label: 'What patient or personal information would it use, and who would see it?',
    shortLabel: 'Personal information use',
    caption: 'Describe the kinds of information only. Do not enter actual patient details.',
    help: 'Why we ask: the reviewers check how patient information would be protected. Example: "Appointment dates and clinic names; only the clinic schedulers would see them."',
    type: 'longText',
    groups: [],
    required: true,
    visibleWhen: whenYesOrUnsure('basics.involvesPHI', 'Patient or personal information may be used'),
    pageGroup: 'design',
    source: 'ARCH-intelligent-routing §4.1 (D-54); ARCH-ai-routing-adds §2A.2',
  },
  choice(ROUTE.application, 'routeDesign', 'design', {
    label: 'Does this request involve an application?',
    shortLabel: 'An application',
    help: `Why we ask: application work is reviewed by Applications.`,
  }),
  {
    id: ROUTE.applicationKinds,
    sectionId: 'routeDesign',
    label: 'Which type of application work is involved? Select all that apply.',
    shortLabel: 'Type of application work',
    help: 'Why we ask: it tells Applications what kind of work this is.',
    type: 'multiChoice',
    options: [
      { id: 'newApp', label: 'New application' },
      { id: 'changeOrFeature', label: 'Change or new feature' },
      { id: 'integration', label: 'Integration between systems' },
      { id: 'universityApp', label: 'University or University of Utah Health application' },
      { id: 'other', label: 'Other' },
      { id: 'unsure', label: 'Unsure' },
    ],
    groups: [],
    required: true,
    visibleWhen: whenYesOrUnsure(ROUTE.application, 'An application may be involved'),
    pageGroup: 'design',
    source: SOURCE,
  },
  // ── Part B, page 3: new products, AI and effort ──
  choice(ROUTE.newProduct, 'routeNew', 'newAndEffort', {
    label: 'Is this request intended to create a new product, service, or invention?',
    shortLabel: 'New product or service',
    help: `Why we ask: new products and inventions may be reviewed by Innovation.`,
  }),
  choice(ROUTE.healthSystemValue, 'routeNew', 'newAndEffort', {
    label: 'Could it provide value to the health system?',
    shortLabel: 'Value to health system',
    help: `Why we ask: Innovation looks at ideas that could help the health system.`,
    visibleWhen: whenYesOrUnsure(ROUTE.newProduct, 'A new product, service or invention may be intended'),
  }),
  choice(ROUTE.insideOutsideOrMarket, 'routeNew', 'newAndEffort', {
    label: 'Could it be used both inside and outside the health system or introduced into the market?',
    shortLabel: 'Outside use or market',
    help: `Why we ask: Innovation looks at ideas that could reach beyond the health system.`,
    visibleWhen: whenYesOrUnsure(ROUTE.newProduct, 'A new product, service or invention may be intended'),
  }),
  choice(ROUTE.usesAI, 'routeNew', 'newAndEffort', {
    label: 'Will the solution use artificial intelligence or machine learning?',
    shortLabel: 'Artificial intelligence',
    caption: 'Examples: generative AI, chatbots, copilots, predictive models, automated recommendations, image recognition, or natural-language processing.',
    help: `Why we ask: AI is reviewed by the AI team.`,
    // The caption's examples, plus the two terms of the label.
    cues: {
      phrases: ['generative AI', 'predictive models', 'automated recommendations', 'image recognition', 'natural-language processing', 'artificial intelligence', 'machine learning'],
      suggests: 'yes',
    },
  }),
  {
    id: 'basics.aiPurpose',
    sectionId: 'routeNew',
    label: 'What would the AI do in this request?',
    shortLabel: 'What the AI would do',
    help: 'Why we ask: it tells the AI team what the AI would be used for. Example: "It would read incoming referral letters and suggest which clinic each one belongs to."',
    type: 'longText',
    groups: [],
    required: true,
    visibleWhen: { label: 'The solution will use AI', eq: [{ answer: ROUTE.usesAI }, 'yes'] },
    pageGroup: 'newAndEffort',
    source: 'ARCH-intelligent-routing §4.1 (D-54)',
  },
  choice(ROUTE.safety, 'routeNew', 'newAndEffort', {
    label: 'Could it affect the safety of patients or staff?',
    shortLabel: 'Patient or staff safety',
    caption: 'Examples: a device used near patients, a change to how medication or clinical alerts are handled, or physical risk to staff.',
    help: 'Why we ask: anything that could affect safety is always reviewed by Compliance and Legal.',
    source: 'ARCH-ai-routing-adds §2A.2 (D-81)',
  }),
  choice(ROUTE.effort, 'routeNew', 'newAndEffort', {
    label: 'How much total IT work do you expect this request to require?',
    shortLabel: 'IT effort',
    help: `Why we ask: larger pieces of work are planned by Project Management.`,
    options: [
      { id: 'le80', label: '80 hours or less' },
      { id: 'gt80', label: 'More than 80 hours' },
      { id: 'unsure', label: 'Unsure' },
    ],
  }),
];

const INFO_RESPONSE: Question = {
  id: 'info.response',
  sectionId: 'info',
  label: 'Your response to the intake coordinator’s request for more information',
  shortLabel: 'Your response',
  help: 'Why we ask: the intake coordinator needs more detail before continuing. Answer in your own words. Do not include patient details.',
  type: 'longText',
  groups: [],
  required: true,
  source: 'ARCH-intelligent-routing §2.3',
};

/** Every request question first, then the governance decision, then the IT domain questions (lint door-question-order). */
export const IT_REQUEST_QUESTIONS: Question[] = [
  ...PART_A_AND_B,
  INFO_RESPONSE,
  // `gov.decision` is marked `decisionOutcome`: staff read it as the outcome of a decided request; the body question (DEC, EAC, ...) is not.
  // Marked here, not in the shared governance questions, so every other type stays exactly as it was.
  ...structuredClone(GOVERNANCE_QUESTIONS).map((q) => (q.id === 'gov.decision' ? { ...q, decisionOutcome: true as const } : q)),
  ...DOOR_QUESTIONS,
];

// ── views (§7.2) ──

const pagedLayout = { kind: 'paged', chunkBy: 'pageGroup', outline: 'stepLabel', aiEntry: 'none' } as const;

// The step bar names each page by what is on it, and the note about "Unsure" is said once at the top of each routing page
// instead of at the end of every question's help (UX-STEP-AUDIT A11).
const ROUND1_PAGE_LABELS: Record<string, string> = {
  aboutRequest: 'Your request',
  aboutOutcome: 'Outcome',
  services: 'IT services',
  design: 'Design and data',
  newAndEffort: 'New work, AI and effort',
};
const ROUND1_PAGE_NOTES: Record<string, string> = { services: UNSURE_NOTE, design: UNSURE_NOTE, newAndEffort: UNSURE_NOTE };

export const IT_REQUEST_VIEWS: View[] = [
  {
    id: ROUND1_VIEW_ID,
    title: 'Your request',
    questionIds: PART_A_AND_B.map((q) => q.id),
    layout: { ...pagedLayout, pageLabels: ROUND1_PAGE_LABELS, pageNotes: ROUND1_PAGE_NOTES },
  },
  {
    id: INFO_RESPONSE_VIEW_ID,
    title: 'More information',
    questionIds: [INFO_RESPONSE.id],
    contextViewIds: [ROUND1_VIEW_ID],
    layout: { ...pagedLayout },
  },
  {
    id: GOVERNANCE_VIEW_ID,
    title: 'Governance decision',
    questionIds: GOVERNANCE_QUESTIONS.map((q) => q.id),
    contextViewIds: [ROUND1_VIEW_ID],
    layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers', 'routing'], density: 'compact', aiEntry: 'none' },
  },
  ...DOOR_VIEWS,
];

// ── workflow (§2.3, §2.4): Innovation's domain workflow, re-pointed ──

function itRequestWorkflow(): WorkflowDefinition {
  const base = domainWorkflow();
  const stage = (id: string): Stage => {
    const s = base.stages.find((x) => x.id === id);
    if (!s) throw new Error(`The base workflow has no stage "${id}".`);
    return s;
  };
  const transition = (id: string): Transition => {
    const t = base.transitions.find((x) => x.id === id);
    if (!t) throw new Error(`The base workflow has no transition "${id}".`);
    return t;
  };

  stage('draft').whatHappensNext = 'You can keep editing. When you send it, the answers decide which IT domains review it, and they start at once.';
  Object.assign(stage('triage'), {
    label: 'With the intake coordinator',
    whatHappensNext: 'The intake coordinator looks at your request, may ask you for more information, and decides which IT domains should review it.',
    // The coordinator routes by hand with a reason; there is no round 2 form (§2.3).
    editable: [],
  });
  stage('moreInfo').whatHappensNext = 'The intake coordinator needs more information from you. Answer it to continue.';
  Object.assign(stage('domainReview'), {
    label: 'With IT domains',
    whatHappensNext: 'Each IT domain that applies answers its short question set and signs off, all at the same time.',
  });
  stage('governance').whatHappensNext = 'A governance body decides. The intake coordinator records the decision.';

  Object.assign(transition('submit'), {
    // The rules route at Send (ADR-R3): one or more routed domains go straight to the IT domains, none go to the coordinator.
    effects: ['assignReference', 'computeRouting', 'openDomainReviews'],
    // Only a settled routing goes straight to the IT domains; an undecided domain would be dropped at Send, so it goes to the coordinator.
    branches: [{ requires: [{ routingDetermined: true }, { minRoutedDomains: 1 }], to: 'domainReview' }],
  });
  transition('sendToDomains').requires = [{ routingDetermined: true }, { minRoutedDomains: 1 }];
  transition('backToTriage').label = 'Back to the intake coordinator';

  // The coordinator may add a domain while the IT domains are reviewing (D-77, ADR-R7); removing stays with the misroute flag.
  return { ...base, routingConfirmation: 'none', routingAddStages: ['domainReview'] };
}

export const IT_REQUEST_WORKFLOW: WorkflowDefinition = itRequestWorkflow();

/** The text questions whose answers are indexed for similar-request search. */
export const IT_REQUEST_INDEXED_QUESTIONS: readonly string[] = ['basics.title', 'strat.problem', 'basics.ideaNarrative', 'basics.beneficiaries', 'basics.expectedOutcome'];

export const IT_REQUEST_DEFINITION: Definition = {
  typeId: IT_REQUEST_TYPE_ID,
  version: 1,
  sections: SECTIONS_OUT,
  questions: IT_REQUEST_QUESTIONS,
  views: IT_REQUEST_VIEWS,
  domains: structuredClone(DOMAINS),
  routing: IT_REQUEST_ROUTING,
  workflow: IT_REQUEST_WORKFLOW,
  rubrics: [],
  aiTasks: [],
  doorRequirements: DOOR_REQUIREMENTS,
  // Similar past requests, for staff only (ARCH-ai-assistance §2.0.3, §2.3). Not indexed: the sponsor, people, attachments, door answers.
  retrieval: { corpora: [{ id: 'requests', kind: 'requests', questionIds: [...IT_REQUEST_INDEXED_QUESTIONS], audience: 'staff' }] },
};
