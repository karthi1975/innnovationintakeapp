// Pure helpers for "what routing says now" and "does the confirmed routing still match". No I/O. Every outcome
// here comes from the routing engine (`computeRouting`); this file only compares and labels.
import type { Definition, DomainId, QuestionId } from '@intake/shared/definitions/types';
import { answersHash, effectiveAnswers } from '@intake/shared/engine/answers/index';
import { collectRefs } from '@intake/shared/engine/condition/index';
import { computeRouting, type RoutingResult } from '@intake/shared/engine/routing/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';

type RoutingDef = Pick<Definition, 'questions' | 'domains' | 'routing'> & { workflow?: Pick<Definition['workflow'], 'routingConfirmation'> };

/** What the BA's confirmation stored: a fingerprint of the routing inputs and of the result (stored under `extra`). */
export interface RoutingConfirmation {
  /** Hash of the effective answers the routing rules read. */
  answersHash: string;
  /** `final` per domain at the time (true routed, false not routed, null undecided). */
  finals: Record<DomainId, boolean | null>;
  by: { oid: string; name: string };
  at: string;
}

export interface ConfirmationState {
  state: 'notConfirmed' | 'confirmed' | 'stale';
  by?: string;
  at?: string;
  /** In words, empty when confirmed. */
  reasons: string[];
}

export const NOT_CONFIRMED = 'Routing has not been confirmed yet. Confirm routing before sending the request to domain review.';
export const STALE_ANSWERS = 'An answer that routing depends on changed since routing was confirmed. Confirm routing again.';
export const STALE_DECISIONS = 'A routing override or decision changed since routing was confirmed. Confirm routing again.';

/** Every question the routing rules read: refs of the computed rules, and the facts the manual domains show. */
export function routingQuestionIds(def: Pick<Definition, 'routing'>): QuestionId[] {
  const ids = new Set<QuestionId>();
  for (const rule of def.routing.rules) {
    if (rule.mode === 'manual') for (const f of rule.factIds) ids.add(f);
    else for (const ref of collectRefs(rule.when)) if ('answer' in ref) ids.add(ref.answer);
  }
  return [...ids];
}

/** The routing engine over what the request holds now, exactly as the workflow engine computes it. */
export function currentRouting(def: RoutingDef, ws: Pick<WorkflowSubmission, 'answers' | 'manualDecisions' | 'overrides'>): RoutingResult {
  return computeRouting(def, {
    answers: effectiveAnswers(def, ws.answers),
    ...(ws.manualDecisions ? { manualDecisions: ws.manualDecisions } : {}),
    ...(ws.overrides ? { overrides: ws.overrides } : {}),
  });
}

export const finalsOf = (r: RoutingResult): Record<DomainId, boolean | null> => Object.fromEntries(r.results.map((x) => [x.domain, x.final]));

export function routingAnswersHash(def: RoutingDef, ws: Pick<WorkflowSubmission, 'answers'>): string {
  return answersHash(effectiveAnswers(def, ws.answers), routingQuestionIds(def));
}

export function readConfirmation(ws: Pick<WorkflowSubmission, 'extra'>): RoutingConfirmation | undefined {
  const c = ws.extra['routingConfirmation'] as Partial<RoutingConfirmation> | undefined;
  if (!c || typeof c.answersHash !== 'string' || typeof c.finals !== 'object' || c.finals === null || !c.by || typeof c.at !== 'string') return undefined;
  return c as RoutingConfirmation;
}

export function buildConfirmation(def: RoutingDef, ws: Pick<WorkflowSubmission, 'answers' | 'manualDecisions' | 'overrides'>, by: { oid: string; name: string }, at: string): RoutingConfirmation {
  return { answersHash: routingAnswersHash(def, ws), finals: finalsOf(currentRouting(def, ws)), by, at };
}

const sameFinals = (a: Record<string, boolean | null>, b: Record<string, boolean | null>): boolean => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => (a[k] ?? null) === (b[k] ?? null));
};

/** Whether the routing the BA confirmed still matches the answers and decisions now. */
export function confirmationState(def: RoutingDef, ws: Pick<WorkflowSubmission, 'answers' | 'manualDecisions' | 'overrides' | 'extra'>): ConfirmationState {
  const c = readConfirmation(ws);
  if (!c) return { state: 'notConfirmed', reasons: [NOT_CONFIRMED] };
  const reasons: string[] = [];
  if (c.answersHash !== routingAnswersHash(def, ws)) reasons.push(STALE_ANSWERS);
  if (!sameFinals(c.finals, finalsOf(currentRouting(def, ws)))) reasons.push(STALE_DECISIONS);
  const who = { by: c.by.name, at: c.at };
  return reasons.length === 0 ? { state: 'confirmed', ...who, reasons } : { state: 'stale', ...who, reasons };
}
