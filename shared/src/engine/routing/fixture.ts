// Test fixture: the nine Innovation domains as the ARCH routing table states them.
// Replaced by the real seed in a later task.
import type { Condition, RoutingDefinition, ComputedDomainRouting } from '../../definitions/types.ts';
import type { RoutingDefinitionView } from './types.ts';

const f = (id: string): { answer: string } => ({ answer: id });
const no = (id: string): Condition => ({ not: { isTrue: f(id) } });
const yes = (id: string): Condition => ({ isTrue: f(id) });

const FACTS: Record<string, string> = {
  'fact.existingServiceScope': 'Is this an existing service scope?',
  'fact.selfHosted': 'Is it self hosted?',
  'fact.hasAgreement': 'Is there an agreement?',
  'fact.existingSolution': 'Is there an existing solution?',
  'fact.requiresDesign': 'Does it require design?',
  'fact.newNonPublicDataAccess': 'Will it read or write new non-public data?',
  'fact.isApplication': 'Is it an application?',
  'fact.hasIntegration': 'Does it have an integration?',
  'fact.featureWorkOnUniversityApps': 'Is it feature work on university applications?',
  'fact.newProductInvention': 'Is it a new product invention?',
  'fact.healthSystemValue': 'Does it have health system value?',
  'fact.externalAndInternal': 'Is it both external and internal?',
  'fact.marketPotential': 'Does it have market introduction potential?',
  'fact.usesAI': 'Is AI anticipated?',
  'fact.estimatedHours': 'Estimated hours of work',
};

const c = (domain: string, when: Condition, reason: string, reasonNotRouted: string, pass: 1 | 2 = 1): ComputedDomainRouting => ({
  domain, mode: 'computed', pass, when, reason, reasonNotRouted, source: 'fixture',
});

export const DOMAINS = ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'innovation', 'ai', 'projectManagement'];
export const FIRST_EIGHT_COMPUTED = DOMAINS.filter((d) => d !== 'innovation' && d !== 'projectManagement');

export const routing: RoutingDefinition = {
  derivedFacts: [{ id: 'routing.otherDomainsRouted', kind: 'countRoutedDomains', pass: 1 }],
  examples: [],
  rules: [
    c('security', no('fact.existingServiceScope'), 'Security reviews new service scope.', 'Security is not needed for an existing service scope.'),
    c('compliance', { all: [no('fact.existingServiceScope'), yes('fact.selfHosted')] }, 'Compliance reviews new self-hosted work.', 'Compliance is not needed.'),
    c('legal', { all: [no('fact.existingServiceScope'), yes('fact.hasAgreement')] }, 'Legal reviews the agreement.', 'Legal is not needed.'),
    c('architecture', { all: [no('fact.existingSolution'), yes('fact.requiresDesign')] }, 'Architecture designs the new solution.', 'Architecture is not needed.'),
    c('data', yes('fact.newNonPublicDataAccess'), 'Data reviews new non-public data access.', 'Data is not needed.'),
    c('applications', { any: [yes('fact.isApplication'), yes('fact.hasIntegration'), yes('fact.featureWorkOnUniversityApps')] }, 'Applications reviews applications and integrations.', 'Applications is not needed.'),
    {
      domain: 'innovation', mode: 'manual', pass: 1, source: 'fixture',
      factIds: ['fact.newProductInvention', 'fact.healthSystemValue', 'fact.externalAndInternal', 'fact.marketPotential'],
      notice: 'The Innovation routing rule is not yet confirmed. Decide whether to route to Innovation and give a reason.',
    },
    c('ai', yes('fact.usesAI'), 'AI reviews AI use.', 'AI is not needed.'),
    c('projectManagement', { any: [{ gt: [f('fact.estimatedHours'), 80] }, { gte: [{ fact: 'routing.otherDomainsRouted' }, 2] }] },
      'Project Management is needed for large or multi-domain work.', 'Project Management is not needed.', 2),
  ],
};

export const view: RoutingDefinitionView = {
  domains: DOMAINS.map((id) => ({ id, label: id === 'projectManagement' ? 'Project Management' : id[0]!.toUpperCase() + id.slice(1) })),
  questions: Object.entries(FACTS).map(([id, label]) => ({ id, label })),
  routing,
};

/** Every fact answered "safe": nothing routes except Security-free baseline. Existing scope = Yes. */
export const quiet = (): Record<string, boolean | number> => ({
  'fact.existingServiceScope': true, 'fact.selfHosted': false, 'fact.hasAgreement': false,
  'fact.existingSolution': true, 'fact.requiresDesign': false, 'fact.newNonPublicDataAccess': false,
  'fact.isApplication': false, 'fact.hasIntegration': false, 'fact.featureWorkOnUniversityApps': false,
  'fact.newProductInvention': false, 'fact.healthSystemValue': false, 'fact.externalAndInternal': false,
  'fact.marketPotential': false, 'fact.usesAI': false, 'fact.estimatedHours': 10,
});
