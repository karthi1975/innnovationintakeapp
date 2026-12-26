// Derived state the requirements and the sign-off rules share: effective answers, routing, answers hash.
import type { AnswerValue, DomainId } from '../../definitions/types.ts';
import { answersHash, sha256Hex } from '../answers/hash.ts';
import { canonical } from '../answers/value.ts';
import { effectiveAnswers } from '../answers/effective.ts';
import { computeRouting } from '../routing/route.ts';
import type { RoutingResult } from '../routing/types.ts';
import type { WorkflowEngineDef, WorkflowSubmission } from './types.ts';

/**
 * The governance decision: a view that a step out of a sign-off stage needs complete AND that is filled in at that stage. A step may also need
 * an earlier form complete (the requester's first one); it is written elsewhere, so it is not the decision.
 */
export function decisionViewIds(def: Pick<WorkflowEngineDef, 'workflow'>): string[] {
  const writtenIn = new Map(def.workflow.stages.filter((s) => s.signOffOpen === true).map((s) => [s.id, new Set(s.editable.map((e) => e.viewId))]));
  const ids = new Set<string>();
  for (const t of def.workflow.transitions) {
    for (const r of t.requires) if ('viewComplete' in r && t.from.some((s) => writtenIn.get(s)?.has(r.viewComplete))) ids.add(r.viewComplete);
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

/**
 * What a confirmed score or summary was made from besides the request's own answers: the committed answers of the IT
 * domains (a score: its own domain's; a summary: all of them) and, for a score, the documents it could read (kind, id and
 * status, never the file name). Left out (or empty) it adds nothing, so a request with no IT-domain work hashes as before.
 */
export interface ConfirmationInputs {
  doorAnswers?: Record<string, AnswerValue> | undefined;
  files?: readonly { id: string; kindId: string; status: string }[] | undefined;
}

/**
 * The hash a confirmed score or summary is stored with, and judged against. Separate from the sign-off hash (which it
 * never changes): the request's answers hash, widened with the inputs above only when there are any.
 */
export function confirmationHash(def: Pick<WorkflowEngineDef, 'workflow' | 'views' | 'questions'>, sub: Pick<WorkflowSubmission, 'answers'>, inputs?: ConfirmationInputs): string {
  const base = currentAnswersHash(def, sub);
  const doorAnswers = Object.fromEntries(Object.entries(inputs?.doorAnswers ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
  const files = [...(inputs?.files ?? [])].map((f) => ({ id: f.id, kindId: f.kindId, status: f.status })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (Object.keys(doorAnswers).length === 0 && files.length === 0) return base;
  return sha256Hex(canonical({ base, doorAnswers, files }));
}

/** True when something was confirmed against inputs that are no longer the request's. A confirmation with no hash (older record) is not judged. */
export function confirmedBeforeChange(def: Pick<WorkflowEngineDef, 'workflow' | 'views' | 'questions'>, sub: Pick<WorkflowSubmission, 'answers'>, hash: string | undefined, inputs?: ConfirmationInputs): boolean {
  return hash !== undefined && hash !== confirmationHash(def, sub, inputs);
}

export function routingOf(def: WorkflowEngineDef, sub: WorkflowSubmission): RoutingResult {
  return computeRouting(def, {
    answers: effectiveOf(def, sub),
    ...(sub.manualDecisions ? { manualDecisions: sub.manualDecisions } : {}),
    ...(sub.overrides ? { overrides: sub.overrides } : {}),
  });
}

export const domainLabel = (def: Pick<WorkflowEngineDef, 'domains'>, id: DomainId): string => def.domains.find((d) => d.id === id)?.label ?? id;
