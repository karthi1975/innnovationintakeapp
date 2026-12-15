// Seed content for bootstrapping an empty definition store (ADR-1). The store is the source of truth afterwards.
export { REQUEST_TYPE_CATALOG, INNOVATION_TYPE_ID, INNOVATION_REFERENCE_PREFIX } from './catalog.ts';
export { INNOVATION_DEFINITION } from './innovation.ts';
export { BANK_QUESTIONS } from './bank.ts';
export { BASICS_QUESTIONS, FACT_QUESTIONS, INFO_QUESTIONS, GOVERNANCE_QUESTIONS, SECTIONS } from './added.ts';
export { VIEWS, ROUND1_VIEW_ID, ROUND2_VIEW_ID, ROUND3_VIEW_ID, INFO_RESPONSE_VIEW_ID, GOVERNANCE_VIEW_ID } from './views.ts';
export { DOMAINS, ROUTING, ROUTING_FACT_IDS, OTHER_DOMAINS_ROUTED_FACT } from './routing.ts';
export { WORKFLOW, STAGE_IDS, STAGES, TRANSITIONS, domainWorkflow } from './workflow.ts';
export { RUBRICS, AI_TASKS, SAMPLE_RUBRIC_ID } from './rubric.ts';
export { composeDomainDefinition, poolQuestion, poolQuestionIds, type DomainTypeSpec } from './composeDomain.ts';
export {
  DOMAIN_TYPE_SPECS,
  DOMAIN_TYPE_DEFINITIONS,
  PUBLISH_ON_SEED,
  DRAFT_QUESTION_SET_LABEL,
  DOMAIN_TYPE_PURPOSES,
  domainTypeDescription,
} from './domainTypes.ts';
