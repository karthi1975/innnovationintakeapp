// What the decisions on a staff task's suggestion (a score, a summary, a follow-up proposal) have in common (AI-4): who decided,
// what, and a history line carrying metadata only (task, ids, model, prompt version, outcome), never the text. The three decision
// routes differ in what an accepted suggestion becomes and where it is stored; the rest is here.
import type { AiTaskKind } from '@intake/shared/definitions/types';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiDecision, AiJob, AiSuggestion } from '@intake/shared/ports/ai';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError } from '../../http/domainError.ts';
import type { AiDeps } from './deps.ts';

export type Outcome = 'accepted' | 'edited' | 'rejected';

export const alreadyDecided = (): DomainError =>
  new DomainError('CONFLICT', 'This suggestion was already dealt with or replaced by a newer one. Reload to see the latest.', { entity: 'aiJob' });

export const staleVersion = (currentVersion: number, entity: 'submission' = 'submission'): DomainError =>
  new DomainError('CONFLICT', 'This changed since you loaded it. Reload and try again.', { currentVersion, entity });

/** The newest suggestion of `task` (in `scope`, a domain, when given) that nobody has dealt with and no newer run replaced. */
export function newestPending(all: readonly AiSuggestion[], task: AiTaskKind, scope?: string): AiSuggestion | undefined {
  const live = all.filter((s) => s.task === task && s.decision === undefined && s.supersededByJobId === undefined && (scope === undefined || (s.payload as { domain?: unknown }).domain === scope));
  return live.at(-1);
}

/** Every suggestion of `task` from the newest run that nobody has dealt with and no newer run replaced, in the AI's order. */
export function newestPendingRun(all: readonly AiSuggestion[], task: AiTaskKind): AiSuggestion[] {
  return all.filter((s) => s.task === task && s.decision === undefined && s.supersededByJobId === undefined);
}

export const decisionOf = (actor: AuthContext, at: string, outcome: Outcome, editedValue?: unknown): AiDecision => ({
  by: actor.oid,
  at,
  accepted: outcome !== 'rejected',
  outcome,
  ...(outcome === 'edited' && editedValue !== undefined ? { editedValue } : {}),
});

/** The history line of a decision. Staff only: the submitter reads the result (a confirmed score or summary), not the AI's part in it. */
export function decisionEvent(
  deps: Pick<AiDeps, 'clock' | 'ids'>,
  ws: { id: string; typeId: string },
  actor: AuthContext,
  suggestion: AiSuggestion,
  job: AiJob | null,
  outcome: Outcome,
  extra: { domain?: string; detail?: Record<string, string | number | boolean> } = {},
): HistoryEvent {
  return {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: deps.clock.now(),
    actor: { oid: actor.oid, name: actor.name },
    action: 'ai.decided',
    ...(extra.domain !== undefined ? { domain: extra.domain } : {}),
    visibility: 'staff',
    detail: {
      task: suggestion.task,
      suggestionId: suggestion.id,
      jobId: suggestion.jobId,
      decision: outcome,
      ...(job?.model !== undefined ? { model: job.model } : {}),
      ...(job?.promptVersion !== undefined ? { promptVersion: job.promptVersion } : {}),
      ...(extra.detail ?? {}),
    },
  };
}

/** Records the decision on the suggestion itself; a second decider (or a replaced suggestion) is 409. */
export async function recordOnSuggestion(deps: Pick<AiDeps, 'aiSuggestions'>, submissionId: string, suggestionId: string, decision: AiDecision): Promise<AiSuggestion> {
  try {
    return await deps.aiSuggestions.decide(submissionId, suggestionId, decision);
  } catch (error) {
    if (error instanceof ConflictError) throw alreadyDecided();
    throw error;
  }
}

/** A decided suggestion is not offered again: the one that was decided, or replaced, is a 409 whoever asks. */
export function assertPending(s: AiSuggestion): void {
  if (s.decision !== undefined || s.supersededByJobId !== undefined) throw alreadyDecided();
}
