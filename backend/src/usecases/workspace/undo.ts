// POST /api/submissions/{id}/undo (D-26): the BA's own last step, with a reason, until the next event. The rules
// are the workflow engine's (`evaluateUndo`); this file loads the history, applies the result and clears what the
// undone step had recorded.
import type { UndoAvailability, UndoRequest, UndoResponse } from '@intake/shared/api/workspace';
import type { Definition } from '@intake/shared/definitions/types';
import { applyUndo, evaluateUndo, type TransitionUndoSnapshot, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError } from '../../http/domainError.ts';
import { authorize, fromAggregate, loadSubmission, toAggregate } from '../submissions/access.ts';
import { buildResponse, loadAllHistory } from '../submissions/response.ts';
import { STEP_RECORDS } from '../submissions/supported.ts';
import type { WorkspaceDeps } from './deps.ts';

/** Another BA trying to undo is a right role at the wrong time, so it is a 409 with reasons, never a 403 (ARCH). */
const refused = (code: string, reasons: string[]): DomainError =>
  code === 'REASON_REQUIRED'
    ? new DomainError('REASON_REQUIRED', reasons[0] ?? 'Say why.', { blockedBy: reasons })
    : new DomainError('REQUIREMENT_UNMET', reasons[0] ?? 'This cannot be undone.', { blockedBy: reasons });

export async function undoLastStep(deps: WorkspaceDeps, actor: AuthContext, id: string, input: UndoRequest): Promise<UndoResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  authorize('undo', actor, { submission: ws });
  if (ws.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });
  }
  const history = await loadAllHistory(deps, id, true);
  const now = deps.clock.now();
  const applied = applyUndo(def, ws, actor, history, { reason: input.reason }, { now, eventId: deps.ids.ulid() });
  if (!applied.ok) throw refused(applied.code, applied.reasons);

  // What the undone step recorded for the submitter (the question, the disqualification) goes with it.
  const undone = (applied.event.detail as { transitionId?: string } | undefined)?.transitionId;
  const field = undone !== undefined ? STEP_RECORDS[undone] : undefined;
  let next: WorkflowSubmission = applied.submission;
  if (field !== undefined) {
    const { [field]: _gone, ...rest } = next;
    void _gone;
    next = rest as WorkflowSubmission;
  }
  // A second "ask for more information" replaced the first one on the request; undoing it puts the first back (the snapshot on the undone event).
  if (undone === 'requestInfo') {
    const undoneId = (applied.event.detail as { undoes?: string } | undefined)?.undoes;
    const before = (history.find((e) => e.id === undoneId)?.detail as { before?: TransitionUndoSnapshot } | undefined)?.before;
    if (before?.infoRequest !== undefined) next = { ...next, infoRequest: before.infoRequest };
    // The reply the second ask removed comes back as it was, with its meta. Events from before this was kept have none: nothing is restored.
    if (before?.infoReply !== undefined) {
      next = { ...next, answers: { ...next.answers, ...before.infoReply.answers } };
      if (before.infoReply.meta !== undefined) next = { ...next, answerMeta: { ...next.answerMeta, ...before.infoReply.meta } };
    }
  }
  // Taking back "ask for more information" takes back the follow-up questions it sent: they are the analyst's again, unsent (T23).
  if (undone === 'requestInfo') {
    const sent = new Set(ws.infoRequest?.followUpIds ?? []);
    next = { ...next, followUps: next.followUps.map((f) => (sent.has(f.id) && f.status === 'sent' ? { ...f, status: 'approved' as const } : f)) };
  }
  const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [applied.event as HistoryEvent]);
  const after = await fromAggregate(deps, committed, loaded.flags);
  return {
    undoneTransitionId: undone ?? '',
    fromStage: ws.stage,
    toStage: after.ws.stage,
    version: committed.version,
    submission: await buildResponse(deps, actor, after),
  };
}

/** Whether this person could undo now, and if not why. Shown beside the step so the BA is never guessing. */
export function undoAvailability(def: Definition, ws: WorkflowSubmission, actor: AuthContext, history: readonly HistoryEvent[]): UndoAvailability {
  const d = evaluateUndo(def, ws, actor, history, { reason: 'placeholder' });
  if (!d.allowed) return { available: false, reasons: d.reasons };
  const t = def.workflow.transitions.find((x) => x.id === d.undoes.action);
  return { available: true, transitionId: d.undoes.action, ...(t ? { label: t.label } : {}), reasons: [] };
}
