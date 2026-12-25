/**
 * decisionApplies: the decision (the outcome, the body, the date) stands on the coordinator's page only while the request is in the stage the
 * decision led to ("decided"). After a reopen, or once the request went on to another end ("Not taken forward"), it no longer applies, and
 * neither do its answers. This mirrors the requester's view (`shared/src/policy/project.ts`: the decision is shown only when the latest move
 * into the current stage was the decision itself).
 */
import { GOVERNANCE_BODY_QUESTION_ID } from '@intake/shared/api/review';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';

const RECORD = 'recordDecision';

type Answers = Record<string, AnswerValue | undefined>;

/** The answers without those of the decision's form, unless the request is in the stage the decision led to. */
export function withoutOldDecision(definition: Definition, stageId: string, answers: Answers): Answers {
  const record = definition.workflow.transitions.find((t) => t.id === RECORD);
  if (record === undefined || record.to === stageId) return answers;
  const viewIds = new Set(record.requires.flatMap((r) => ('viewComplete' in r ? [r.viewComplete] : [])));
  const decisionQuestions = new Set(definition.views.filter((v) => viewIds.has(v.id)).flatMap((v) => v.questionIds));
  // In governance (a stage the decision is recorded from) the body the request was sent to is true and useful: only it stays.
  const keep = record.from.includes(stageId) ? GOVERNANCE_BODY_QUESTION_ID : undefined;
  return Object.fromEntries(Object.entries(answers).filter(([id]) => id === keep || !decisionQuestions.has(id)));
}
