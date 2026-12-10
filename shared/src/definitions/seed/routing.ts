// Routing for the Innovation seed (ARCH "Routing (Innovation seed)"; D-3, D-11, D-14).
// Open question O-1: the Innovation rule is deliberately NOT computed.
import type { AnswerValue, Condition, Domain, DomainRouting, RoutingDefinition, RoutingExample } from '../types.ts';

export const DOMAINS: Domain[] = [
  { id: 'security', label: 'Security' },
  { id: 'compliance', label: 'Compliance' },
  { id: 'legal', label: 'Legal' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'data', label: 'Data' },
  { id: 'applications', label: 'Applications / Portfolio' },
  { id: 'innovation', label: 'Innovation' },
  { id: 'ai', label: 'AI' },
  { id: 'projectManagement', label: 'Project Management' },
];

export const ROUTING_FACT_IDS = [
  'fact.existingServiceScope',
  'fact.selfHosted',
  'fact.hasAgreement',
  'fact.existingSolution',
  'fact.requiresDesign',
  'fact.newNonPublicDataAccess',
  'fact.isApplication',
  'fact.hasIntegration',
  'fact.featureWorkOnUniversityApps',
  'fact.newProductInvention',
  'fact.healthSystemValue',
  'fact.externalAndInternal',
  'fact.marketPotential',
  'fact.usesAI',
  'fact.estimatedHours',
] as const;

export const OTHER_DOMAINS_ROUTED_FACT = 'routing.otherDomainsRouted';
const SOURCE = 'IT Domain Routing Rules (1).docx';

const yes = (id: string, label: string): Condition => ({ label, isTrue: { answer: id } });
const no = (id: string, label: string): Condition => ({ label: `Not: ${label}`, not: yes(id, label) });

const inScope = 'The work is within the scope of an existing service';
const existingScopeNo = no('fact.existingServiceScope', inScope);

const RULES: DomainRouting[] = [
  {
    domain: 'security',
    mode: 'computed',
    pass: 1,
    when: existingScopeNo,
    reason: 'The work is not within the scope of an existing service.',
    reasonNotRouted: 'The work is within the scope of an existing service.',
    source: SOURCE,
  },
  {
    domain: 'compliance',
    mode: 'computed',
    pass: 1,
    when: { all: [existingScopeNo, yes('fact.selfHosted', 'The solution is self hosted')] },
    reason: 'The work is not within the scope of an existing service, and the solution is self hosted.',
    reasonNotRouted: 'The work is within the scope of an existing service, or the solution is not self hosted.',
    source: SOURCE,
  },
  {
    domain: 'legal',
    mode: 'computed',
    pass: 1,
    when: { all: [existingScopeNo, yes('fact.hasAgreement', 'There is an agreement')] },
    reason: 'The work is not within the scope of an existing service, and there is an agreement.',
    reasonNotRouted: 'The work is within the scope of an existing service, or there is no agreement.',
    source: SOURCE,
  },
  {
    domain: 'architecture',
    mode: 'computed',
    pass: 1,
    when: {
      all: [no('fact.existingSolution', 'There is an existing solution'), yes('fact.requiresDesign', 'The work requires design')],
    },
    reason: 'There is no existing solution, and the work requires design.',
    reasonNotRouted: 'There is an existing solution, or the work does not require design.',
    source: SOURCE,
  },
  {
    domain: 'data',
    mode: 'computed',
    pass: 1,
    when: yes('fact.newNonPublicDataAccess', 'New read or write access to non-public data'),
    reason: 'The work reads or writes non-public data beyond any access that already exists.',
    reasonNotRouted: 'The work does not read or write non-public data beyond existing access.',
    source: SOURCE,
  },
  {
    domain: 'applications',
    mode: 'computed',
    pass: 1,
    when: {
      any: [
        yes('fact.isApplication', 'It is an application'),
        yes('fact.hasIntegration', 'It has an integration'),
        yes('fact.featureWorkOnUniversityApps', 'It has feature work on university applications'),
      ],
    },
    reason: 'It is an application, has an integration, or has feature work on university applications.',
    reasonNotRouted: 'It is not an application, has no integration, and has no feature work on university applications.',
    source: SOURCE,
  },
  {
    domain: 'innovation',
    mode: 'manual',
    pass: 1,
    factIds: ['fact.newProductInvention', 'fact.healthSystemValue', 'fact.externalAndInternal', 'fact.marketPotential'],
    notice: 'The Innovation routing rule is not yet confirmed. Decide whether to route to Innovation and give a reason.',
    source: SOURCE,
  },
  {
    domain: 'ai',
    mode: 'computed',
    pass: 1,
    when: yes('fact.usesAI', 'The solution is anticipated to use artificial intelligence'),
    reason: 'The solution is anticipated to use artificial intelligence.',
    reasonNotRouted: 'The solution is not anticipated to use artificial intelligence.',
    source: SOURCE,
  },
  {
    domain: 'projectManagement',
    mode: 'computed',
    pass: 2,
    when: {
      any: [
        { label: 'More than 80 hours of work', gt: [{ answer: 'fact.estimatedHours' }, 80] },
        { label: 'Two or more other domains are routed', gte: [{ fact: OTHER_DOMAINS_ROUTED_FACT }, 2] },
      ],
    },
    reason: 'The work is estimated at more than 80 hours, or two or more other domains are routed.',
    reasonNotRouted: 'The work is estimated at 80 hours or fewer, and fewer than two other domains are routed.',
    source: SOURCE,
  },
];

// ── executable examples (run by the linter at publish) ──
// expectRouted is listed in domain order. Every example sets the Innovation decision so none waits on the BA.

const BASE: Record<string, AnswerValue> = {
  'fact.existingServiceScope': true,
  'fact.selfHosted': false,
  'fact.hasAgreement': false,
  'fact.existingSolution': true,
  'fact.requiresDesign': false,
  'fact.newNonPublicDataAccess': false,
  'fact.isApplication': false,
  'fact.hasIntegration': false,
  'fact.featureWorkOnUniversityApps': false,
  'fact.newProductInvention': false,
  'fact.healthSystemValue': false,
  'fact.externalAndInternal': false,
  'fact.marketPotential': false,
  'fact.usesAI': false,
  'fact.estimatedHours': 10,
};

const example = (
  id: string,
  label: string,
  change: Record<string, AnswerValue>,
  expectRouted: string[],
  extra: Pick<RoutingExample, 'manualDecisions' | 'overrides' | 'expectUndetermined'> = {},
): RoutingExample => ({
  id,
  label,
  answers: { ...BASE, ...change },
  ...(extra.manualDecisions === undefined ? { manualDecisions: { innovation: false } } : { manualDecisions: extra.manualDecisions }),
  ...(extra.overrides === undefined ? {} : { overrides: extra.overrides }),
  ...(extra.expectUndetermined === undefined ? {} : { expectUndetermined: extra.expectUndetermined }),
  expectRouted,
});

const EXAMPLES: RoutingExample[] = [
  example('none', 'Nothing triggers: no domain is routed', {}, []),
  example('security-routed', 'Not within an existing service: Security only', { 'fact.existingServiceScope': false }, ['security']),
  example(
    'compliance-routed',
    'Not an existing service and self hosted: Security and Compliance, which brings in Project Management',
    { 'fact.existingServiceScope': false, 'fact.selfHosted': true },
    ['security', 'compliance', 'projectManagement'],
  ),
  example(
    'compliance-not-routed',
    'Self hosted but within an existing service: nothing routed',
    { 'fact.selfHosted': true },
    [],
  ),
  example(
    'legal-routed',
    'Not an existing service and an agreement: Security and Legal, which brings in Project Management',
    { 'fact.existingServiceScope': false, 'fact.hasAgreement': true },
    ['security', 'legal', 'projectManagement'],
  ),
  example(
    'legal-not-routed',
    'An agreement but within an existing service: nothing routed',
    { 'fact.hasAgreement': true },
    [],
  ),
  example(
    'architecture-routed',
    'No existing solution and design needed: Architecture',
    { 'fact.existingSolution': false, 'fact.requiresDesign': true },
    ['architecture'],
  ),
  example(
    'architecture-not-routed-no-design',
    'No existing solution but no design needed: nothing routed',
    { 'fact.existingSolution': false },
    [],
  ),
  example(
    'architecture-not-routed-existing',
    'Design needed but a solution exists: nothing routed',
    { 'fact.requiresDesign': true },
    [],
  ),
  example('data-routed', 'New non-public data access: Data', { 'fact.newNonPublicDataAccess': true }, ['data']),
  example('applications-routed-application', 'It is an application: Applications', { 'fact.isApplication': true }, ['applications']),
  example('applications-routed-integration', 'It has an integration: Applications', { 'fact.hasIntegration': true }, ['applications']),
  example(
    'applications-routed-feature-work',
    'Feature work on university applications: Applications',
    { 'fact.featureWorkOnUniversityApps': true },
    ['applications'],
  ),
  example('ai-routed', 'Uses AI: AI', { 'fact.usesAI': true }, ['ai']),
  example(
    'innovation-routed-by-hand',
    'The BA routes Innovation by hand: Innovation',
    {},
    ['innovation'],
    { manualDecisions: { innovation: true } },
  ),
  example(
    'innovation-not-routed-by-hand',
    'The four Innovation facts are yes but the BA decides not to route: nothing routed',
    {
      'fact.newProductInvention': true,
      'fact.healthSystemValue': true,
      'fact.externalAndInternal': true,
      'fact.marketPotential': true,
    },
    [],
    { manualDecisions: { innovation: false } },
  ),
  example('pm-81-hours', 'PM edge: 81 hours alone routes Project Management', { 'fact.estimatedHours': 81 }, ['projectManagement']),
  example('pm-80-hours', 'PM edge: exactly 80 hours alone does not route Project Management', { 'fact.estimatedHours': 80 }, []),
  example(
    'pm-80-hours-two-others',
    'PM edge: 80 hours with two other domains (Data, AI) routes Project Management',
    { 'fact.estimatedHours': 80, 'fact.newNonPublicDataAccess': true, 'fact.usesAI': true },
    ['data', 'ai', 'projectManagement'],
  ),
  example(
    'pm-80-hours-one-other',
    'PM edge: 80 hours with one other domain (Data) does not route Project Management',
    { 'fact.estimatedHours': 80, 'fact.newNonPublicDataAccess': true },
    ['data'],
  ),
  example(
    'pm-innovation-tips-count',
    'PM edge: a BA decision to route Innovation is the second domain and routes Project Management',
    { 'fact.newNonPublicDataAccess': true },
    ['data', 'innovation', 'projectManagement'],
    { manualDecisions: { innovation: true } },
  ),
  example(
    'pm-innovation-declined-keeps-count',
    'PM edge: with the Innovation decision "no", Data alone does not route Project Management',
    { 'fact.newNonPublicDataAccess': true },
    ['data'],
    { manualDecisions: { innovation: false } },
  ),
  example(
    'pm-override-removes-domain',
    'PM edge: an override removing AI drops the count to one, so Project Management is not routed',
    { 'fact.newNonPublicDataAccess': true, 'fact.usesAI': true },
    ['data'],
    { overrides: { ai: false } },
  ),
  example(
    'pm-override-removes-pm',
    'Override: the BA removes Project Management although the work is over 80 hours',
    { 'fact.estimatedHours': 90 },
    [],
    { overrides: { projectManagement: false } },
  ),
  {
    id: 'security-undetermined',
    label:
      'Existing-service answer missing: Security is undetermined; Compliance and Legal are not routed because their other part is no',
    answers: Object.fromEntries(Object.entries(BASE).filter(([key]) => key !== 'fact.existingServiceScope')),
    manualDecisions: { innovation: false },
    expectRouted: [],
    expectUndetermined: ['security'],
  },
];

export const ROUTING: RoutingDefinition = {
  rules: RULES,
  derivedFacts: [{ id: OTHER_DOMAINS_ROUTED_FACT, kind: 'countRoutedDomains', pass: 1 }],
  examples: EXAMPLES,
};
