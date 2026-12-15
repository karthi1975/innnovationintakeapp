export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Scenarios run, in this order, only when the store was empty. Each backend task appends one import
// and one entry (T11: drafts and a request in triage, and so on).
import type { SeedScenario } from '../scenario.ts';
import { attachmentsScenario } from './attachments.ts';
import { baScenario } from './ba.ts';
import { demoScenario } from './demo.ts';
import { domainTypesScenario } from './domainTypes.ts';
import { pagingScenario } from './paging.ts';
import { pathsScenario } from './paths.ts';
import { reviewScenario } from './review.ts';
import { scoredScenario } from './scored.ts';
import { submitterScenario } from './submitter.ts';

export const SCENARIOS: readonly SeedScenario[] = [submitterScenario, baScenario, pagingScenario, reviewScenario, attachmentsScenario, scoredScenario];

/** Run after the sample set-up is published (they need its door requirements), and only when it is on. The demo run comes last: it moves two earlier requests on and adds two new ones after every other request. */
export const PATH_SCENARIOS: readonly SeedScenario[] = [pathsScenario, domainTypesScenario, demoScenario];
