// Undo (D-26): the same actor, with a reason, only while no later event exists on the request.
import type { AuthContext, HistoryEvent } from '../../ports/models.ts';
import { omit } from './omit.ts';
import { actorMayRun } from './roles.ts';
import type { ApplyTransitionResult, TransitionUndoSnapshot } from './transition.ts';
import type { ApplyContext, Refusal, WorkflowEngineDef, WorkflowSubmission } from './types.ts';

const refuse = (code: Refusal['code'], ...reasons: string[]): Refusal => ({ allowed: false, code, reasons });

/** Latest event by time; ties fall to the later array position. */
export function latestEvent(history: readonly HistoryEvent[]): HistoryEvent | undefined {
  let best: HistoryEvent | undefined;
  for (const e of history) if (best === undefined || e.at >= best.at) best = e;
  return best;
}

export type UndoDecision = { allowed: true; undoes: HistoryEvent } | Refusal;

export function evaluateUndo(
  def: WorkflowEngineDef,
  sub: WorkflowSubmission,
  actor: AuthContext,
  history: readonly HistoryEvent[],
  input: { reason?: string | undefined },
): UndoDecision {
  const last = latestEvent(history);
  if (!last) return refuse('REQUIREMENT_UNMET', 'There is nothing to undo.');
  const t = def.workflow.transitions.find((x) => x.id === last.action);
  if (!t || !t.undoable) {
    const hadUndoable = history.some((e) => e !== last && def.workflow.transitions.some((x) => x.id === e.action && x.undoable));
    return refuse(
      'REQUIREMENT_UNMET',
      hadUndoable ? 'A later event exists on this request, so the earlier step can no longer be undone.' : 'The latest event on this request cannot be undone.',
    );
  }
  if (last.actor.oid !== actor.oid) return refuse('WRONG_ROLE', 'Only the person who made this change can undo it.');
  if (!actorMayRun(actor, t, sub)) return refuse('WRONG_ROLE', 'You no longer have the role needed to undo this step.');
  if (sub.stage !== last.toStage) return refuse('REQUIREMENT_UNMET', 'The request is no longer where this step left it.');
  const unsupported = (t.effects ?? []).filter((e) => e !== 'computeRouting');
  if (unsupported.length > 0) return refuse('REQUIREMENT_UNMET', `"${t.label}" has effects that cannot be reversed (${unsupported.join(', ')}).`);
  if (input.reason === undefined || input.reason.trim() === '') return refuse('REASON_REQUIRED', 'Say why you are undoing this.');
  return { allowed: true, undoes: last };
}

export function applyUndo(
  def: WorkflowEngineDef,
  sub: WorkflowSubmission,
  actor: AuthContext,
  history: readonly HistoryEvent[],
  input: { reason?: string | undefined },
  ctx: ApplyContext,
): ApplyTransitionResult {
  const d = evaluateUndo(def, sub, actor, history, input);
  if (!d.allowed) return { ok: false, ...d };
  const e = d.undoes;
  const detail = (e.detail ?? {}) as { before?: TransitionUndoSnapshot; reasonVisibleToSubmitter?: boolean };
  const before = detail.before;
  const rest = omit(sub, 'previousStage', 'routing');
  const next: WorkflowSubmission = {
    ...rest,
    stage: e.fromStage as string,
    ...(before?.previousStage !== undefined ? { previousStage: before.previousStage } : {}),
    ...(before?.hadRouting && before.routing ? { routing: before.routing } : {}),
    stageEnteredAt: before?.stageEnteredAt ?? ctx.now,
    updatedAt: ctx.now,
  };
  const event: HistoryEvent = {
    id: ctx.eventId,
    submissionId: sub.id,
    typeId: sub.typeId,
    at: ctx.now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'undo',
    ...(e.toStage !== undefined ? { fromStage: e.toStage } : {}),
    ...(e.fromStage !== undefined ? { toStage: e.fromStage } : {}),
    reason: (input.reason as string).trim(),
    visibility: 'all',
    detail: { undoes: e.id, transitionId: e.action, reasonVisibleToSubmitter: detail.reasonVisibleToSubmitter ?? false },
  };
  return { ok: true, submission: next, event };
}
