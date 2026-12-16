// The definition the routingAdds evaluation runs against (ARCH-ai-routing-adds §3.1, §7; task RA-11).
//
// The harness reads the criteria from the definition it is given. The seed (RA-10, `withRoutingAdds`) is the source of truth. Until
// the seed carries the criteria, the table of ARCH §3.1 is used, written here, so the harness and its tests can run. The switch is
// automatic: as soon as `IT_REQUEST_DEFINITION` or `withRoutingAdds(IT_REQUEST_DEFINITION)` yields criteria, those are used and
// `ARCH_CRITERIA` is ignored. To force the table, change `PREFER_SEED` below to false (the one-line switch, the other way).
import type { Definition, DomainCriterion } from '@intake/shared/definitions/types';
import * as seed from '@intake/shared/definitions/seed/index';
import { IT_REQUEST_DEFINITION, ROUTE } from '@intake/shared/definitions/seed/index';

export const PREFER_SEED = true;

/** The criteria of ARCH §3.1, one line each. Texts are short stand-ins built from the rule reasons and the question captions. */
export const ARCH_CRITERIA: readonly DomainCriterion[] = [
  { id: 'security.notExistingService', domains: ['security'], questionIds: [ROUTE.existingService], negationIsEvidence: true, text: 'The request cannot be completed entirely through an existing, approved IT service without changing it.' },
  { id: 'security.networkedDevice', domains: ['security'], questionIds: [ROUTE.existingService], text: 'A new device or system will connect to University networks or systems.' },
  { id: 'compliance.universityHosted', domains: ['compliance'], questionIds: [ROUTE.universityHosted], text: 'The request is not entirely within an existing service and the University will host or operate the solution.' },
  { id: 'legal.agreement', domains: ['legal'], questionIds: [ROUTE.agreement, ROUTE.agreementOutsideScope], text: 'A new or changed agreement outside an existing service is needed: a contract, license, subscription or terms of use.' },
  { id: 'architecture.newDesign', domains: ['architecture'], questionIds: [ROUTE.newDesign], text: 'The request needs a new solution or a new technical design.' },
  { id: 'data.nonPublicData', domains: ['data'], questionIds: [ROUTE.nonPublicData], text: 'The solution reads, creates, changes, transfers or stores nonpublic data in a new way.' },
  { id: 'applications.application', domains: ['applications'], questionIds: [ROUTE.application, ROUTE.applicationKinds], text: 'The request involves an application: new application work, an integration, or a feature on a University application.' },
  { id: 'innovation.newProduct', domains: ['innovation'], questionIds: [ROUTE.newProduct, ROUTE.healthSystemValue, ROUTE.insideOutsideOrMarket], text: 'The request may create a new product, service or invention that could be used outside the health system or reach the market.' },
  { id: 'ai.usesAI', domains: ['ai'], questionIds: [ROUTE.usesAI], text: 'The solution uses artificial intelligence or machine learning.' },
  { id: 'personal.data', domains: ['data', 'security', 'compliance'], questionIds: [ROUTE.personalInfo], text: 'The request uses patient health information or other personal information about people.' },
  { id: 'personal.outsideParty', domains: ['data', 'security', 'compliance', 'legal'], questionIds: [ROUTE.personalInfo, ROUTE.outsideParty], text: 'Patient or personal information will be held, hosted, processed or received by someone outside the University.' },
  { id: 'safety.risk', domains: ['compliance', 'legal'], questionIds: [ROUTE.safety], text: 'A way the change could harm a patient or a member of staff: a device near patients, a change to medication or clinical alerts, or physical risk to staff.' },
];

export type CriteriaSource = 'seed' | 'arch-table';

function fromSeed(): Definition | undefined {
  if (!PREFER_SEED) return undefined;
  if ((IT_REQUEST_DEFINITION.routing.criteria ?? []).length > 0) return IT_REQUEST_DEFINITION;
  const withRoutingAdds = (seed as unknown as Record<string, unknown>)['withRoutingAdds'];
  if (typeof withRoutingAdds !== 'function') return undefined;
  try {
    const def = withRoutingAdds(IT_REQUEST_DEFINITION) as Definition;
    return (def.routing.criteria ?? []).length > 0 ? def : undefined;
  } catch {
    return undefined;
  }
}

const seeded = fromSeed();

/** The definition the evaluation uses: the seed's when it has the criteria, else the IT request plus the ARCH §3.1 table. */
export const EVAL_DEFINITION: Definition = seeded ?? { ...IT_REQUEST_DEFINITION, routing: { ...IT_REQUEST_DEFINITION.routing, criteria: ARCH_CRITERIA.map((c) => ({ ...c, domains: [...c.domains], questionIds: [...c.questionIds] })) } };

export const CRITERIA_SOURCE: CriteriaSource = seeded !== undefined ? 'seed' : 'arch-table';

/** The cap: the task's `maxItems` when the definition has the task, else the seed value of ARCH §12 (2). */
export const MAX_ITEMS: number = EVAL_DEFINITION.aiTasks.find((t) => t.kind === 'routingAdds')?.maxItems ?? 2;

export const criteriaOf = (): readonly DomainCriterion[] => EVAL_DEFINITION.routing.criteria ?? [];
