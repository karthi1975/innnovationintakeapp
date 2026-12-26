// A reply belongs to the question it was written for. The page says which one (`answersAskAt`, the `infoRequest.at` it shows); a question
// that was taken back, answered or replaced meanwhile refuses the save and the send. The check reads the request the write is made from,
// and that write only succeeds on the same version, so a question cannot change between the check and the write.
import { STAGE_IDS } from '@intake/shared/definitions/seed/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { DomainError, invalid } from '../../http/domainError.ts';
import type { SubmissionDeps } from './deps.ts';
import { loadAllHistory } from './response.ts';
import { toWorkflowSubmission } from './workflowSubmission.ts';

type Outcome = 'saved' | 'sent';

/** Refuses when the open question is not the one the words were written for. Not given: nothing is checked (a page from before this existed). */
export function assertSameAsk(ws: Pick<WorkflowSubmission, 'stage' | 'infoRequest'>, answersAskAt: string | undefined, outcome: Outcome): void {
  if (answersAskAt === undefined || (ws.stage === STAGE_IDS.moreInfo && ws.infoRequest?.at === answersAskAt)) return;
  throw new DomainError('QUESTION_CHANGED', `The question changed while you were writing. Nothing was ${outcome}.`);
}

/** After a write lost a race: says so with the same code when what changed was the question. */
export async function assertSameAskNow(deps: Pick<SubmissionDeps, 'submissionReader'>, id: string, answersAskAt: string | undefined, outcome: Outcome): Promise<void> {
  if (answersAskAt === undefined) return;
  const fresh = await deps.submissionReader.load(id);
  if (fresh) assertSameAsk(toWorkflowSubmission(fresh, []), answersAskAt, outcome);
}

/** For the steps: only the reply answers a question. */
export function assertAskOfStep(ws: Pick<WorkflowSubmission, 'stage' | 'infoRequest'>, transitionId: string, answersAskAt: string | undefined): void {
  if (answersAskAt === undefined) return;
  if (transitionId !== 'respondInfo') throw invalid('A question only goes with "Send my answers".', { answersAskAt: ['Leave this out for any other step.'] });
  assertSameAsk(ws, answersAskAt, 'sent');
}

/**
 * The instant of a new question: `now`, or the next free millisecond when an earlier question of this request has it (two servers' clocks can
 * differ). `at` is what tells questions apart, and a question that was taken back is only left in the history, so that is where to look.
 */
export async function askInstant(deps: Pick<SubmissionDeps, 'submissionReader'>, id: string, now: string): Promise<string> {
  const taken = new Set((await loadAllHistory(deps, id, true)).filter((e) => e.action === 'requestInfo').map((e) => e.at));
  let at = now;
  while (taken.has(at)) at = new Date(Date.parse(at) + 1).toISOString();
  return at;
}
