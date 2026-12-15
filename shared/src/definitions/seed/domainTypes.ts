// The eight domain request types as data (ARCH-domain-request-types §3, §5). Question ids only: the wording lives in the
// question bank and the library. Adding a type is adding an entry to `DOMAIN_TYPE_SPECS`.
import { getLibraryItem } from '../library/index.ts';
import type { Definition } from '../types.ts';
import { composeDomainDefinition, type DomainTypeSpec } from './composeDomain.ts';

/** The three questions every type opens with (§3.0). */
const OPENING = ['basics.title', 'basics.description', 'strat.sponsor'] as const;

/** The IRQ question ids in form order, read from the library item's view so they are not typed twice. */
const irqQuestionIds = (): string[] => {
  const view = getLibraryItem('security-irq-questions')?.edits.find((e) => e.op === 'add' && e.collection === 'view');
  if (!view || view.op !== 'add' || view.collection !== 'view') throw new Error('The library item "security-irq-questions" has no view.');
  return view.item.questionIds;
};

const inExistingService = { 'fact.existingServiceScope': true };
const notInExistingService = { 'fact.existingServiceScope': false };

export const DOMAIN_TYPE_SPECS: readonly DomainTypeSpec[] = [
  {
    typeId: 'security',
    domainId: 'security',
    // §3.2: the IRQ supplies the title and description (reused ids); the sponsor follows the form.
    round1: ['basics.title', 'basics.description', ...irqQuestionIds(), 'strat.sponsor'],
    round2: ['fact.existingServiceScope', 'sec.riskClass'],
    exampleAnswers: { met: notInExistingService, notMet: inExistingService },
  },
  {
    typeId: 'compliance',
    domainId: 'compliance',
    round1: [...OPENING],
    round2: ['fact.existingServiceScope', 'fact.selfHosted', 'sec.phi', 'sec.regulatory', 'sec.dataClassification', 'sec.auditability'],
    exampleAnswers: {
      met: { ...notInExistingService, 'fact.selfHosted': true },
      notMet: { ...notInExistingService, 'fact.selfHosted': false },
    },
  },
  {
    typeId: 'legal',
    domainId: 'legal',
    round1: [...OPENING],
    round2: ['fact.existingServiceScope', 'fact.hasAgreement', 'sec.legalComplexity'],
    exampleAnswers: {
      met: { ...notInExistingService, 'fact.hasAgreement': true },
      notMet: { ...notInExistingService, 'fact.hasAgreement': false },
    },
  },
  {
    typeId: 'architecture',
    domainId: 'architecture',
    round1: [...OPENING],
    round2: [
      'fact.existingSolution',
      'fact.requiresDesign',
      'tech.effort',
      'tech.maturity',
      'tech.integrations',
      'tech.archAlignment',
      'tech.scalability',
      'tech.techDebt',
      'tech.infrastructure',
      'tech.dataRequirements',
    ],
    exampleAnswers: {
      met: { 'fact.existingSolution': false, 'fact.requiresDesign': true },
      notMet: { 'fact.existingSolution': true, 'fact.requiresDesign': true },
    },
  },
  {
    typeId: 'edw',
    domainId: 'data',
    round1: [
      ...OPENING,
      'strat.problem',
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
      'basics.usesAI',
      'door.researchOrGrant',
      'door.irbApproved',
      'door.thirdPartySharing',
      'door.dataLocation',
      'door.retainForRetirement',
    ],
    round2: ['fact.newNonPublicDataAccess'],
    exampleAnswers: { met: { 'fact.newNonPublicDataAccess': true }, notMet: { 'fact.newNonPublicDataAccess': false } },
  },
  {
    typeId: 'applications',
    domainId: 'applications',
    round1: [
      ...OPENING,
      'lbc.owners',
      'lbc.stakeholders',
      'lbc.hypothesis',
      'lbc.outcomeHypothesis',
      'lbc.leadingIndicators',
      'door.inScope',
      'door.outOfScope',
      'ops.reliability',
      'tech.scalability',
      'lbc.mvpFeatures',
      'lbc.additionalFeatures',
      'basics.beneficiaries',
      'tech.integrations',
      'tech.archAlignment',
      'strat.areas',
      'ops.support',
      'ops.maintenance',
      'ops.ownership',
      'lbc.mvpCost',
      'fin.capex',
      'fin.opex',
      'fin.savings',
      'fin.revenue',
      'fin.roi',
      'fin.alternatives',
      'lbc.sequencing',
      'lbc.notes',
    ],
    round2: ['fact.isApplication', 'fact.hasIntegration', 'fact.featureWorkOnUniversityApps'],
    exampleAnswers: {
      met: { 'fact.isApplication': true, 'fact.hasIntegration': false, 'fact.featureWorkOnUniversityApps': false },
      notMet: { 'fact.isApplication': false, 'fact.hasIntegration': false, 'fact.featureWorkOnUniversityApps': false },
    },
  },
  {
    typeId: 'ai',
    domainId: 'ai',
    round1: [...OPENING, 'basics.usesAI', 'basics.aiPurpose'],
    round2: ['fact.usesAI', 'risk.aiReliance', 'sec.aiExplainability'],
    exampleAnswers: { met: { 'fact.usesAI': true }, notMet: { 'fact.usesAI': false } },
  },
  {
    typeId: 'projectManagement',
    domainId: 'projectManagement',
    round1: [...OPENING],
    round2: [
      'fact.estimatedHours',
      'tech.effort',
      'risk.delivery',
      'risk.unprovenTech',
      'risk.performance',
      'risk.adverseOutcomes',
      'risk.misuse',
      'risk.aiReliance',
      'risk.adoptionResistance',
      'risk.changeMgmt',
      'risk.financial',
      'ops.support',
      'ops.ownership',
      'ops.maintenance',
      'ops.reliability',
      'ops.dr',
      'ops.vendorLockIn',
    ],
    exampleAnswers: { met: { 'fact.estimatedHours': 81 }, notMet: { 'fact.estimatedHours': 80 } },
  },
];

/** The types published at version 1 when a store is seeded (§5 item 2; the recommendation is all eight). */
export const PUBLISH_ON_SEED: readonly string[] = DOMAIN_TYPE_SPECS.map((s) => s.typeId);

/** Shown in the catalog description of every type that carries a draft question set (§5 item 1). */
export const DRAFT_QUESTION_SET_LABEL = 'Draft question set from the reference documents, for feedback.';

/** One purpose line per type (§5 item 1, from the workbook's "Graphic" sheet). */
export const DOMAIN_TYPE_PURPOSES: Readonly<Record<string, string>> = {
  edw: 'Evaluates data needs, availability, and integration with the Enterprise Data Warehouse.',
  security: 'Assesses security risks, access, and controls.',
  compliance: 'Reviews regulatory requirements and compliance obligations.',
  legal: 'Assesses legal risks, contracts, privacy, and policy implications.',
  architecture: 'Evaluates alignment with enterprise architecture, standards, and technology roadmaps.',
  applications: 'Assesses impact on existing applications, reuse opportunities, and portfolio alignment.',
  ai: 'Evaluates opportunities and risks related to AI/ML, including governance and responsible use.',
  projectManagement: 'Assesses effort, resourcing, dependencies, and project intake/prioritization.',
};

/** The catalog description of a type: its purpose line plus the draft label. */
export const domainTypeDescription = (typeId: string): string => `${DOMAIN_TYPE_PURPOSES[typeId] ?? ''} ${DRAFT_QUESTION_SET_LABEL}`.trim();

export const DOMAIN_TYPE_DEFINITIONS: readonly Definition[] = DOMAIN_TYPE_SPECS.map(composeDomainDefinition);
