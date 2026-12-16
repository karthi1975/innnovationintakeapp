// Routing for the IT request type (ARCH-intelligent-routing §3.1, §3.2, §3.9). The requester answers the questionnaire's
// routing questions (Part B) with Yes / No / Unsure; Unsure routes. The rules read closed choice answers only, so the
// condition language and the engine need no change (ADR-R1).
import type { AnswerValue, Condition, DomainRouting, RoutingDefinition, RoutingExample } from '../types.ts';
import { DOMAINS, OTHER_DOMAINS_ROUTED_FACT } from './routing.ts';

/** The question ids of Part B (§3.1). */
export const ROUTE = {
  existingService: 'route.existingService',
  universityHosted: 'route.universityHosted',
  agreement: 'route.agreement',
  agreementOutsideScope: 'route.agreementOutsideScope',
  newDesign: 'route.newDesign',
  nonPublicData: 'route.nonPublicData',
  application: 'route.application',
  applicationKinds: 'route.applicationKinds',
  newProduct: 'route.newProduct',
  healthSystemValue: 'route.healthSystemValue',
  insideOutsideOrMarket: 'route.insideOutsideOrMarket',
  usesAI: 'route.usesAI',
  /** Patient or personal information (the id is shared with Innovation's own question; ARCH-ai-routing-adds §2A.2). */
  personalInfo: 'basics.involvesPHI',
  outsideParty: 'route.outsideParty',
  safety: 'route.safety',
  effort: 'route.effort',
} as const;

/** The ids of the domains, in the order of `DOMAINS`. */
export const IT_REQUEST_DOMAINS = DOMAINS;

const PHI = ROUTE.personalInfo;

const SOURCE = 'Intake Tool Routing Requirements.docx; IT Domain Routing Rules (1).docx';

const answered = (id: string, label: string): Condition => ({ label, answered: { answer: id } });
/** True when the requester chose Yes or Unsure, which both route. */
const yesOrUnsure = (id: string, label: string): Condition => ({ label, in: [{ answer: id }, ['yes', 'unsure']] });
const noOrUnsure = (id: string, label: string): Condition => ({ label, in: [{ answer: id }, ['no', 'unsure']] });

/** A Yes or Unsure on patient or personal information, an outside party holding it, and safety (D-80, D-81). */
// The patient question is shown only under nonpublic data, so the rule reads that gate too: a hidden answer never routes.
const pd: Condition = {
  all: [yesOrUnsure(ROUTE.nonPublicData, 'Nonpublic data may be used'), yesOrUnsure(PHI, 'The request may use patient or personal information')],
};
const op = yesOrUnsure(ROUTE.outsideParty, 'An outside party may hold, host, process or receive the information');
const safe = yesOrUnsure(ROUTE.safety, 'The request could affect the safety of patients or staff');

const q1NoOrUnsure = noOrUnsure(ROUTE.existingService, 'The request is not entirely within an existing, approved IT service');

const RULES: DomainRouting[] = [
  {
    domain: 'security',
    mode: 'computed',
    pass: 1,
    when: { any: [q1NoOrUnsure, pd] },
    reason: 'The request cannot be completed entirely through an existing, approved IT service without changing it, or it may use patient or personal information.',
    reasonNotRouted: 'The request can be completed entirely through an existing, approved IT service without changing it, and it does not use patient or personal information.',
    source: SOURCE,
  },
  {
    domain: 'compliance',
    mode: 'computed',
    pass: 1,
    when: {
      any: [
        { all: [q1NoOrUnsure, yesOrUnsure(ROUTE.universityHosted, 'The solution is hosted or operated by the University')] },
        pd,
        safe,
      ],
    },
    reason:
      'The request is not entirely within an existing service and may be hosted or operated by the University, or it may use patient or personal information, or it could affect the safety of patients or staff.',
    reasonNotRouted:
      'The request is entirely within an existing service or is not hosted or operated by the University, and it uses no patient or personal information and does not affect safety.',
    source: SOURCE,
  },
  {
    domain: 'legal',
    mode: 'computed',
    pass: 1,
    when: {
      any: [
        {
          all: [
            yesOrUnsure(ROUTE.agreement, 'A new or changed agreement is needed'),
            yesOrUnsure(ROUTE.agreementOutsideScope, 'The request is outside the scope of an existing, approved IT service'),
          ],
        },
        { all: [pd, { any: [op, yesOrUnsure(ROUTE.agreement, 'A new or changed agreement is needed')] }] },
        safe,
      ],
    },
    reason:
      'The request may need a new or changed agreement outside an existing service, or patient or personal information may go to an outside party or be covered by an agreement, or it could affect the safety of patients or staff.',
    reasonNotRouted:
      'The request needs no new or changed agreement outside an existing service, no patient or personal information goes to an outside party, and it does not affect safety.',
    source: SOURCE,
  },
  {
    domain: 'architecture',
    mode: 'computed',
    pass: 1,
    when: yesOrUnsure(ROUTE.newDesign, 'A new solution or a new technical design is needed'),
    reason: 'The request may need a new solution or a new technical design.',
    reasonNotRouted: 'The request needs no new solution and no new technical design.',
    source: SOURCE,
  },
  {
    domain: 'data',
    mode: 'computed',
    pass: 1,
    when: yesOrUnsure(ROUTE.nonPublicData, 'Nonpublic data is used in a new way'),
    reason: 'The solution may read, create, change, transfer or store nonpublic data in a new way.',
    reasonNotRouted: 'The solution does not use nonpublic data in a new way.',
    source: SOURCE,
  },
  {
    domain: 'applications',
    mode: 'computed',
    pass: 1,
    // Q6a is required when shown and includes Unsure, so "any option selected" routes, as the questionnaire says.
    when: { all: [yesOrUnsure(ROUTE.application, 'The request involves an application'), answered(ROUTE.applicationKinds, 'A type of application work is selected')] },
    reason: 'The request may involve an application, and a type of application work was selected.',
    reasonNotRouted: 'The request does not involve an application.',
    source: SOURCE,
  },
  {
    domain: 'innovation',
    mode: 'computed',
    pass: 1,
    when: {
      all: [
        yesOrUnsure(ROUTE.newProduct, 'The request may create a new product, service or invention'),
        yesOrUnsure(ROUTE.healthSystemValue, 'It could provide value to the health system'),
        yesOrUnsure(ROUTE.insideOutsideOrMarket, 'It could be used inside and outside the health system, or reach the market'),
      ],
    },
    reason:
      'The request may create a new product, service or invention that could provide value to the health system and be used inside and outside it or reach the market. Rule taken from the questionnaire, not yet confirmed (O-1).',
    reasonNotRouted: 'The request is not a new product, service or invention with value to the health system and use inside and outside it or in the market.',
    source: SOURCE,
  },
  {
    domain: 'ai',
    mode: 'computed',
    pass: 1,
    when: yesOrUnsure(ROUTE.usesAI, 'The solution uses artificial intelligence or machine learning'),
    reason: 'The solution may use artificial intelligence or machine learning.',
    reasonNotRouted: 'The solution does not use artificial intelligence or machine learning.',
    source: SOURCE,
  },
  {
    domain: 'projectManagement',
    mode: 'computed',
    pass: 2,
    when: {
      any: [
        { label: 'More than 80 hours of IT work, or not sure', in: [{ answer: ROUTE.effort }, ['gt80', 'unsure']] },
        { label: 'Two or more other IT domains are routed', gte: [{ fact: OTHER_DOMAINS_ROUTED_FACT }, 2] },
      ],
    },
    reason: 'The IT work is estimated at more than 80 hours or you were not sure, or more than one IT domain is involved.',
    reasonNotRouted: 'The IT work is estimated at 80 hours or less, and fewer than two other IT domains are involved.',
    source: SOURCE,
  },
];

// ── executable examples (run by the publish check) ──
// BASE routes nothing. A `null` removes a key (a follow-up that is hidden because its parent answer does not show it).

const BASE: Record<string, AnswerValue> = {
  [ROUTE.existingService]: 'yes',
  [ROUTE.agreement]: 'no',
  [ROUTE.newDesign]: 'no',
  [ROUTE.nonPublicData]: 'no',
  [ROUTE.application]: 'no',
  [ROUTE.newProduct]: 'no',
  [ROUTE.usesAI]: 'no',
  [ROUTE.safety]: 'no',
  [ROUTE.effort]: 'le80',
};

const kinds = (...selected: string[]): AnswerValue => ({ selected });

const example = (
  id: string,
  label: string,
  change: Record<string, AnswerValue | null>,
  expectRouted: string[],
  extra: Pick<RoutingExample, 'overrides'> = {},
): RoutingExample => {
  const answers: Record<string, AnswerValue> = { ...BASE };
  for (const [k, v] of Object.entries(change)) {
    if (v === null) delete answers[k];
    else answers[k] = v;
  }
  return { id, label, answers, ...(extra.overrides === undefined ? {} : { overrides: extra.overrides }), expectRouted };
};

const EXAMPLES: RoutingExample[] = [
  example('none', 'Every answer is a firm No (or Yes to an existing service): nothing is routed', {}, []),
  example('security-no', 'Not an existing service (No), not hosted by the University: Security', { [ROUTE.existingService]: 'no', [ROUTE.universityHosted]: 'no' }, ['security']),
  example('security-unsure', 'Unsure about an existing service, not hosted: Security', { [ROUTE.existingService]: 'unsure', [ROUTE.universityHosted]: 'no' }, ['security']),
  example(
    'compliance-yes',
    'Not an existing service and hosted by the University: Security and Compliance, which brings in Project Management',
    { [ROUTE.existingService]: 'no', [ROUTE.universityHosted]: 'yes' },
    ['security', 'compliance', 'projectManagement'],
  ),
  example(
    'compliance-unsure',
    'Unsure about both the service and the hosting: Security and Compliance, which brings in Project Management',
    { [ROUTE.existingService]: 'unsure', [ROUTE.universityHosted]: 'unsure' },
    ['security', 'compliance', 'projectManagement'],
  ),
  example('compliance-hidden', 'An existing service (Yes) hides the hosting question, so a stale hosting answer never routes', { [ROUTE.universityHosted]: 'yes' }, []),
  example('legal-yes', 'A new agreement outside an existing service: Legal', { [ROUTE.agreement]: 'yes', [ROUTE.agreementOutsideScope]: 'yes' }, ['legal']),
  example('legal-unsure', 'Unsure about the agreement and its scope: Legal', { [ROUTE.agreement]: 'unsure', [ROUTE.agreementOutsideScope]: 'unsure' }, ['legal']),
  example('legal-inside-scope', 'A changed agreement that stays inside an existing service: nothing routed', { [ROUTE.agreement]: 'yes', [ROUTE.agreementOutsideScope]: 'no' }, []),
  example('legal-no-agreement', 'No agreement, so the scope question is hidden: nothing routed', { [ROUTE.agreementOutsideScope]: 'yes' }, []),
  example('architecture-yes', 'A new solution or design: Architecture', { [ROUTE.newDesign]: 'yes' }, ['architecture']),
  example('architecture-unsure', 'Unsure whether a new design is needed: Architecture', { [ROUTE.newDesign]: 'unsure' }, ['architecture']),
  example('data-yes', 'Nonpublic data in a new way, no patient or personal information: Data', { [ROUTE.nonPublicData]: 'yes', [PHI]: 'no' }, ['data']),
  example('data-unsure', 'Unsure about nonpublic data, no patient or personal information: Data', { [ROUTE.nonPublicData]: 'unsure', [PHI]: 'no' }, ['data']),
  example('applications-yes', 'An application, a new application: Applications', { [ROUTE.application]: 'yes', [ROUTE.applicationKinds]: kinds('newApp') }, ['applications']),
  example('applications-unsure', 'Unsure about an application, Unsure selected: Applications', { [ROUTE.application]: 'unsure', [ROUTE.applicationKinds]: kinds('unsure') }, ['applications']),
  example(
    'applications-several-kinds',
    'An integration and a university application: Applications',
    { [ROUTE.application]: 'yes', [ROUTE.applicationKinds]: kinds('integration', 'universityApp') },
    ['applications'],
  ),
  example('applications-no', 'No application, so the kinds question is hidden: nothing routed', { [ROUTE.applicationKinds]: kinds('newApp') }, []),
  example('ai-yes', 'Uses AI: AI', { [ROUTE.usesAI]: 'yes' }, ['ai']),
  example('ai-unsure', 'Unsure about AI: AI', { [ROUTE.usesAI]: 'unsure' }, ['ai']),
  example(
    'innovation-yes',
    'A new product with value, used inside and outside or in the market: Innovation',
    { [ROUTE.newProduct]: 'yes', [ROUTE.healthSystemValue]: 'yes', [ROUTE.insideOutsideOrMarket]: 'yes' },
    ['innovation'],
  ),
  example(
    'innovation-unsure',
    'Unsure on all three Innovation questions: Innovation',
    { [ROUTE.newProduct]: 'unsure', [ROUTE.healthSystemValue]: 'unsure', [ROUTE.insideOutsideOrMarket]: 'unsure' },
    ['innovation'],
  ),
  example(
    'innovation-internal-only',
    'A new product only for the clinic, not outside and not for the market: nothing routed',
    { [ROUTE.newProduct]: 'yes', [ROUTE.healthSystemValue]: 'yes', [ROUTE.insideOutsideOrMarket]: 'no' },
    [],
  ),
  example(
    'innovation-no-value',
    'A new product with no value to the health system: nothing routed',
    { [ROUTE.newProduct]: 'yes', [ROUTE.healthSystemValue]: 'no', [ROUTE.insideOutsideOrMarket]: 'yes' },
    [],
  ),
  example('pm-over-80', 'More than 80 hours: Project Management', { [ROUTE.effort]: 'gt80' }, ['projectManagement']),
  example('pm-unsure-effort', 'Unsure about the effort: Project Management', { [ROUTE.effort]: 'unsure' }, ['projectManagement']),
  example(
    'pm-two-others',
    'Two other domains (Data, AI) with 80 hours or less: Project Management by count',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'no', [ROUTE.usesAI]: 'yes' },
    ['data', 'ai', 'projectManagement'],
  ),
  example('pm-one-other', 'One other domain (Data) with 80 hours or less: no Project Management', { [ROUTE.nonPublicData]: 'yes', [PHI]: 'no' }, ['data']),
  example(
    'pm-innovation-counts',
    'Innovation is one of the two domains that bring in Project Management',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'no', [ROUTE.newProduct]: 'yes', [ROUTE.healthSystemValue]: 'yes', [ROUTE.insideOutsideOrMarket]: 'yes' },
    ['data', 'innovation', 'projectManagement'],
  ),
  example(
    'everything-unsure',
    'Unsure about everything (a short, vague description): all nine domains',
    {
      [ROUTE.existingService]: 'unsure',
      [ROUTE.universityHosted]: 'unsure',
      [ROUTE.agreement]: 'unsure',
      [ROUTE.agreementOutsideScope]: 'unsure',
      [ROUTE.newDesign]: 'unsure',
      [ROUTE.nonPublicData]: 'unsure',
      [PHI]: 'unsure',
      [ROUTE.outsideParty]: 'unsure',
      [ROUTE.application]: 'unsure',
      [ROUTE.applicationKinds]: kinds('unsure'),
      [ROUTE.newProduct]: 'unsure',
      [ROUTE.healthSystemValue]: 'unsure',
      [ROUTE.insideOutsideOrMarket]: 'unsure',
      [ROUTE.usesAI]: 'unsure',
      [ROUTE.safety]: 'unsure',
      [ROUTE.effort]: 'unsure',
    },
    ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'innovation', 'ai', 'projectManagement'],
  ),
  example(
    'medication-robot',
    'A robot that hands out medication, reads orders from the record system, uses AI and patient information: eight domains, not Innovation',
    {
      [ROUTE.existingService]: 'no',
      [ROUTE.universityHosted]: 'yes',
      [ROUTE.agreement]: 'unsure',
      [ROUTE.agreementOutsideScope]: 'unsure',
      [ROUTE.newDesign]: 'yes',
      [ROUTE.nonPublicData]: 'yes',
      [PHI]: 'yes',
      [ROUTE.outsideParty]: 'no',
      [ROUTE.application]: 'yes',
      [ROUTE.applicationKinds]: kinds('integration', 'universityApp'),
      [ROUTE.newProduct]: 'no',
      [ROUTE.usesAI]: 'yes',
      [ROUTE.effort]: 'unsure',
    },
    ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'ai', 'projectManagement'],
  ),
  example(
    'vendor-translation-service',
    'A vendor-hosted service under a new contract that sends patient text to it: Compliance is routed because patient information is used',
    {
      [ROUTE.existingService]: 'no',
      [ROUTE.universityHosted]: 'no',
      [ROUTE.agreement]: 'yes',
      [ROUTE.agreementOutsideScope]: 'yes',
      [ROUTE.newDesign]: 'unsure',
      [ROUTE.nonPublicData]: 'yes',
      [PHI]: 'yes',
      [ROUTE.outsideParty]: 'yes',
      [ROUTE.application]: 'unsure',
      [ROUTE.applicationKinds]: kinds('unsure'),
      [ROUTE.usesAI]: 'unsure',
      [ROUTE.effort]: 'unsure',
    },
    ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'ai', 'projectManagement'],
  ),
  example(
    'wearable-invention',
    'A new device the hospital builds on its own servers and could sell, over 300 hours',
    {
      [ROUTE.existingService]: 'no',
      [ROUTE.universityHosted]: 'yes',
      [ROUTE.newDesign]: 'yes',
      [ROUTE.newProduct]: 'yes',
      [ROUTE.healthSystemValue]: 'yes',
      [ROUTE.insideOutsideOrMarket]: 'yes',
      [ROUTE.effort]: 'gt80',
    },
    ['security', 'compliance', 'architecture', 'innovation', 'projectManagement'],
  ),
  example(
    'personal-yes',
    'Patient or personal information, nothing else: Data, Security and Compliance, which brings in Project Management',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'yes', [ROUTE.outsideParty]: 'no' },
    ['data', 'security', 'compliance', 'projectManagement'],
  ),
  example(
    'personal-unsure',
    'Unsure about patient or personal information: Data, Security and Compliance, which brings in Project Management',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'unsure', [ROUTE.outsideParty]: 'no' },
    ['data', 'security', 'compliance', 'projectManagement'],
  ),
  example(
    'personal-outside-party',
    'Patient or personal information that an outside party holds: Legal as well',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'yes', [ROUTE.outsideParty]: 'yes' },
    ['data', 'security', 'compliance', 'legal', 'projectManagement'],
  ),
  example(
    'personal-agreement-inside-scope',
    'Patient or personal information with an agreement that stays inside an existing service: Legal as well',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'yes', [ROUTE.outsideParty]: 'no', [ROUTE.agreement]: 'yes', [ROUTE.agreementOutsideScope]: 'no' },
    ['data', 'security', 'compliance', 'legal', 'projectManagement'],
  ),
  example(
    'personal-inside-university',
    'Patient or personal information that stays inside University systems, with no agreement: no Legal',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'yes', [ROUTE.outsideParty]: 'no', [ROUTE.agreement]: 'no' },
    ['data', 'security', 'compliance', 'projectManagement'],
  ),
  example(
    'personal-hidden',
    'No nonpublic data hides the patient question, so a stale Yes (and a stale outside party Yes) routes nothing',
    { [ROUTE.nonPublicData]: 'no', [PHI]: 'yes', [ROUTE.outsideParty]: 'yes' },
    [],
  ),
  example('safety-yes', 'It could affect safety: Compliance and Legal, which brings in Project Management', { [ROUTE.safety]: 'yes' }, ['compliance', 'legal', 'projectManagement']),
  example('safety-unsure', 'Unsure about safety: Compliance and Legal, which brings in Project Management', { [ROUTE.safety]: 'unsure' }, ['compliance', 'legal', 'projectManagement']),
  example(
    'safety-and-personal',
    'Safety and personal information together: Data, Security, Compliance and Legal, each once, with Project Management',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'yes', [ROUTE.outsideParty]: 'no', [ROUTE.safety]: 'yes' },
    ['data', 'security', 'compliance', 'legal', 'projectManagement'],
  ),
  example(
    'override-removes-pm',
    'Override: a person removes Project Management although the work is over 80 hours',
    { [ROUTE.effort]: 'gt80' },
    [],
    { overrides: { projectManagement: false } },
  ),
  example(
    'override-adds-legal',
    'Override: a person adds Legal although nothing in the answers routes it',
    {},
    ['legal'],
    { overrides: { legal: true } },
  ),
  example(
    'override-lowers-count',
    'Override: removing AI drops the count to one, so Project Management is not routed',
    { [ROUTE.nonPublicData]: 'yes', [PHI]: 'no', [ROUTE.usesAI]: 'yes' },
    ['data'],
    { overrides: { ai: false } },
  ),
];

export const IT_REQUEST_ROUTING: RoutingDefinition = {
  rules: RULES,
  derivedFacts: [{ id: OTHER_DOMAINS_ROUTED_FACT, kind: 'countRoutedDomains', pass: 1 }],
  examples: EXAMPLES,
};
