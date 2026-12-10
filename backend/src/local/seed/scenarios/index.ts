export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Scenarios run, in this order, only when the store was empty. Each backend task appends one import
// and one entry (T11: drafts and a request in triage, and so on).
import type { SeedScenario } from '../scenario.ts';
import { baScenario } from './ba.ts';
import { pagingScenario } from './paging.ts';
import { reviewScenario } from './review.ts';
import { submitterScenario } from './submitter.ts';

export const SCENARIOS: readonly SeedScenario[] = [submitterScenario, baScenario, pagingScenario, reviewScenario];
