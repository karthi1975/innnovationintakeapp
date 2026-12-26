// What a step takes beside its reason, checked: the governance body and the follow-up questions. Each goes with one step only.
import { GOVERNANCE_BODY_QUESTION_ID } from '@intake/shared/api/review';
import type { Definition } from '@intake/shared/definitions/types';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { invalid } from '../../http/domainError.ts';

/** The body the BA picked, checked against the options of the governance body question (D-4). */
export function governanceBodyFor(def: Definition, picked: string | undefined): string | undefined {
  const q = def.questions.find((x) => x.id === GOVERNANCE_BODY_QUESTION_ID);
  if (!q) return undefined;
  const options = q.options ?? [];
  if (picked === undefined || picked.trim() === '') {
    throw invalid('Pick the governance body.', { governanceBodyId: [`Choose who decides: ${options.map((o) => o.label).join(', ')}.`] });
  }
  if (!options.some((o) => o.id === picked)) {
    throw invalid('That governance body does not exist.', { governanceBodyId: [`Choose one of: ${options.map((o) => o.label).join(', ')}.`] });
  }
  return picked;
}

/** The ids of approved follow-ups to send: each must exist and still be approved (not sent, answered or withdrawn); repeats count once. */
export function sendableFollowUps(ws: Pick<WorkflowSubmission, 'followUps'>, ids: readonly string[] | undefined): string[] {
  const unique = [...new Set(ids ?? [])];
  const bad = unique.filter((id) => ws.followUps.find((f) => f.id === id)?.status !== 'approved');
  if (bad.length > 0)
    throw invalid('Some of the follow-up questions cannot be sent.', { followUpIds: bad.map((id) => `"${id}" is not an approved follow-up question waiting to be sent.`) });
  return unique;
}

export function rejectFollowUps(ids: readonly string[] | undefined): string[] {
  if (ids !== undefined && ids.length > 0) throw invalid('Follow-up questions only go with "Ask for more information".', { followUpIds: ['Leave this out for any other step.'] });
  return [];
}

export function rejectBody(picked: string | undefined): undefined {
  if (picked !== undefined) throw invalid('A governance body only goes with "Send to governance".', { governanceBodyId: ['Leave this out for any other step.'] });
  return undefined;
}
