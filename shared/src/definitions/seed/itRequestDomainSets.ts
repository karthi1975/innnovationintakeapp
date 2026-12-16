// The nine domain question sets of the IT request type (ARCH-intelligent-routing §4.2, §4.3, ADR-R4).
// Each set is one door `questions` requirement `<domain>.questions` over one door view `door.<domain>`. A question has one
// owner (R = required, O = optional); other domains see it read-only as context. A requirement applies only while its
// domain's routing is final and true (ARCH-door §4), so the set of an unrouted domain never appears.
import type { DoorRequirement } from '../doors.ts';
import { doorView, undecidedSettings } from '../library/common.ts';
import type { DomainId, Question, QuestionId, Section, View } from '../types.ts';
import { BANK_QUESTIONS } from './bank.ts';
import { SECTIONS } from './added.ts';

export type Need = 'R' | 'O';

export interface SetRow {
  id: QuestionId;
  need: Need;
  /** The other domains that see this question's answer read-only. */
  context: readonly DomainId[] | 'all';
}

export interface DomainSet {
  domain: DomainId;
  label: string;
  purpose: string;
  rows: readonly SetRow[];
}

const R = (id: string, ...context: DomainId[]): SetRow => ({ id, need: 'R', context });
const O = (id: string, ...context: DomainId[]): SetRow => ({ id, need: 'O', context });

const SOURCE = 'Innovation Intake Questions.pdf; ARCH-intelligent-routing.md §4.2';

/** In domain order; each domain's rows are in the order §4.2 gives them, required questions first. */
export const DOMAIN_SETS: readonly DomainSet[] = [
  {
    domain: 'security',
    label: 'Security questions',
    purpose: 'The one question Security needs from a request routed to it, beyond what the requester has already told us.',
    rows: [R('sec.riskClass')],
  },
  {
    domain: 'compliance',
    label: 'Compliance questions',
    purpose: 'What Compliance needs to review regulatory requirements, data classification and auditability.',
    rows: [R('sec.regulatory', 'legal'), R('sec.dataClassification', 'data'), R('sec.auditability', 'security')],
  },
  {
    domain: 'legal',
    label: 'Legal questions',
    purpose: 'What Legal needs to judge how complex the legal and privacy review will be.',
    rows: [R('sec.legalComplexity', 'compliance')],
  },
  {
    domain: 'architecture',
    label: 'Architecture questions',
    purpose: 'What Architecture needs to check fit with the enterprise architecture, standards and technology roadmaps.',
    rows: [
      R('tech.archAlignment', 'applications'),
      R('tech.scalability', 'applications'),
      R('tech.techDebt'),
      R('tech.infrastructure', 'security', 'compliance'),
      R('ops.reliability', 'applications'),
      R('ops.vendorLockIn', 'legal'),
      O('tech.maturity'),
      O('risk.unprovenTech', 'projectManagement'),
      O('risk.performance', 'projectManagement'),
      O('ops.dr', 'security'),
    ],
  },
  {
    domain: 'data',
    label: 'Data questions',
    purpose: 'What the Data team needs to understand the data a request needs, and how it must be delivered.',
    rows: [R('tech.dataRequirements', 'architecture')],
  },
  {
    domain: 'applications',
    label: 'Applications questions',
    purpose: 'What Applications and Portfolio needs: costs, expected returns, alternatives and the systems involved.',
    rows: [
      R('fin.capex', 'projectManagement', 'architecture'),
      R('fin.opex', 'projectManagement'),
      R('fin.savings'),
      R('fin.revenue', 'innovation'),
      R('fin.alternatives', 'architecture'),
      R('tech.integrations', 'architecture', 'data'),
      O('fin.roi'),
      O('fin.unitEconomics', 'innovation'),
      O('ops.support', 'projectManagement'),
      O('ops.ownership', 'projectManagement'),
      O('ops.maintenance', 'projectManagement'),
    ],
  },
  {
    domain: 'innovation',
    label: 'Innovation questions',
    purpose: 'What Innovation needs to judge the idea: its category, and the clinical and patient value it could bring.',
    rows: [
      { id: 'strat.category', need: 'R', context: 'all' },
      R('clin.quality'),
      R('clin.safety', 'compliance', 'ai'),
      R('clin.patientExperience'),
      R('clin.providerExperience'),
      O('strat.regulatoryTrends', 'compliance'),
      O('clin.evidence'),
      O('clin.populationHealth'),
      O('clin.equity'),
      O('ux.workflowImpact'),
      O('ux.experience'),
      O('ux.behaviorChange'),
      O('ux.training', 'projectManagement'),
      O('ux.adoptionLikelihood'),
      O('ux.pilotData'),
    ],
  },
  {
    domain: 'ai',
    label: 'AI questions',
    purpose: 'What the AI team needs to review the use of AI and automation, and how it will be explained.',
    // sec.aiExplainability is required only when risk.aiReliance is Yes (its own visibility rule, kept from the bank).
    rows: [R('risk.aiReliance', 'projectManagement'), R('sec.aiExplainability'), O('risk.misuse')],
  },
  {
    domain: 'projectManagement',
    label: 'Project Management questions',
    purpose: 'What Project Management needs to assess effort, delivery risk and the cost of delay.',
    rows: [
      R('fin.costOfDelay'),
      R('tech.effort', 'architecture'),
      R('risk.delivery'),
      O('risk.adoptionResistance', 'innovation'),
      O('risk.changeMgmt'),
      O('risk.financial', 'applications'),
    ],
  },
];

/** The section that holds every optional question, so the page can show it folded below the required ones. */
export const OPTIONAL_SECTION_ID = 'doorMore';
export const OPTIONAL_SECTION_TITLE = 'More questions (optional)';

export const doorViewId = (domain: DomainId): string => `door.${domain}`;
export const doorRequirementId = (domain: DomainId): string => `${domain}.questions`;

const bankQuestion = (id: QuestionId): Question => {
  const q = BANK_QUESTIONS.find((b) => b.id === id);
  if (!q) throw new Error(`The domain set uses the question "${id}", which is not in the question bank.`);
  return q;
};

/** The door-scoped copy of a bank question. Wording, type and options are the bank's; whether it is required comes from the set. */
function doorCopy(row: SetRow): Question {
  const q = structuredClone(bankQuestion(row.id));
  // A carry-forward reads a request answer that this type does not have; the bank's own required flag is replaced by the set's.
  delete q.carryForward;
  delete q.required;
  if (row.need === 'O') q.sectionId = OPTIONAL_SECTION_ID;
  else q.required = true;
  q.groups = [];
  q.scope = 'door';
  return q;
}

/** Every door question, in set order, so a condition (sec.aiExplainability) comes after the question it reads. */
export const DOOR_QUESTIONS: Question[] = DOMAIN_SETS.flatMap((s) => s.rows.map(doorCopy));

/** The sections the door questions use: the bank's own, plus the one for optional questions. Order is set by the caller. */
export function doorSections(): Omit<Section, 'order'>[] {
  const used = new Set(DOOR_QUESTIONS.map((q) => q.sectionId));
  const fromBank = SECTIONS.filter((s) => used.has(s.id) && s.id !== OPTIONAL_SECTION_ID).map((s) => ({ id: s.id, title: s.title, ...(s.intro === undefined ? {} : { intro: s.intro }) }));
  return [...fromBank, { id: OPTIONAL_SECTION_ID, title: OPTIONAL_SECTION_TITLE }];
}

const contextFor = (domain: DomainId): QuestionId[] =>
  DOMAIN_SETS.filter((s) => s.domain !== domain).flatMap((s) =>
    s.rows.filter((r) => r.context === 'all' || r.context.includes(domain)).map((r) => r.id),
  );

export const DOOR_VIEWS: View[] = DOMAIN_SETS.map((s) =>
  doorView(
    doorViewId(s.domain),
    s.label,
    // Required first, then optional, each in set order.
    [...s.rows.filter((r) => r.need === 'R'), ...s.rows.filter((r) => r.need === 'O')].map((r) => r.id),
    contextFor(s.domain),
  ),
);

/**
 * Settings decided by D-69 (2): the reviewer of the domain answers while the request is in domain review, and sign-off waits
 * for the required questions. Settings that are choices: it always applies, and the requester sees the status only (QA B-1: the domains' own questions and answers are for the IT domains in this slice).
 */
export const DOOR_REQUIREMENTS: DoorRequirement[] = DOMAIN_SETS.map(
  (s): DoorRequirement => ({
    kind: 'questions',
    id: doorRequirementId(s.domain),
    domain: s.domain,
    label: s.label,
    purpose: s.purpose,
    status: 'active',
    settings: {
      ...undecidedSettings(),
      responsible: ['reviewer'],
      openIn: ['domainReview'],
      blocks: { signOff: true, transitionIds: [] },
      appliesWhen: 'always',
      submitterSees: 'status',
    },
    contact: null,
    source: SOURCE,
    viewId: doorViewId(s.domain),
  }),
);
