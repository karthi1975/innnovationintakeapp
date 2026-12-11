// Derived state the requirements and the sign-off rules share: effective answers, routing, answers hash.
import type { AnswerValue, DomainId } from '../../definitions/types.ts';
import { answersHash } from '../answers/hash.ts';
import { effectiveAnswers } from '../answers/effective.ts';
import { computeRouting } from '../routing/route.ts';
import type { RoutingResult } from '../routing/types.ts';
import type { WorkflowEngineDef, WorkflowSubmission } from './types.ts';

/** Views required to be complete by a transition that leaves a sign-off stage: the governance decision. */
export function decisionViewIds(def: Pick<WorkflowEngineDef, 'workflow'>): string[] {
  const open = new Set(def.workflow.stages.filter((s) => s.signOffOpen === true).map((s) => s.id));
  const ids = new Set<string>();
  for (const t of def.workflow.transitions) {
    if (!t.from.some((s) => open.has(s))) continue;
    for (const r of t.requires) if ('viewComplete' in r) ids.add(r.viewComplete);
  }
  return [...ids];
}

/**
 * Question ids a sign-off covers: everything except the governance decision, which is written after sign-off, and
 * door-scoped questions, which belong to one door's own hash (ADR-D12) so door work never makes another door stale.
 */
export function signOffQuestionIds(def: Pick<WorkflowEngineDef, 'workflow' | 'views' | 'questions'>): string[] {
  const skip = new Set<string>();
  const decisionViews = new Set(decisionViewIds(def));
  for (const v of def.views) if (decisionViews.has(v.id)) for (const id of v.questionIds) skip.add(id);
  return def.questions.filter((q) => q.scope !== 'door').map((q) => q.id).filter((id) => !skip.has(id));
}

export function effectiveOf(def: Pick<WorkflowEngineDef, 'questions'>, sub: Pick<WorkflowSubmission, 'answers'>): Record<string, AnswerValue> {
  return effectiveAnswers(def, sub.answers);
}

/** Hash of the effective answers a sign-off is made against. */
export function currentAnswersHash(def: Pick<WorkflowEngineDef, 'workflow' | 'views' | 'questions'>, sub: Pick<WorkflowSubmission, 'answers'>): string {
  return answersHash(effectiveOf(def, sub), signOffQuestionIds(def));
}

export function routingOf(def: WorkflowEngineDef, sub: WorkflowSubmission): RoutingResult {
  return computeRouting(def, {
    answers: effectiveOf(def, sub),
    ...(sub.manualDecisions ? { manualDecisions: sub.manualDecisions } : {}),
    ...(sub.overrides ? { overrides: sub.overrides } : {}),
  });
}

export const domainLabel = (def: Pick<WorkflowEngineDef, 'domains'>, id: DomainId): string => def.domains.find((d) => d.id === id)?.label ?? id;
