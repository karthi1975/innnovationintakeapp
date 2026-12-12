// The shared-question rule (D-60) and what the request owner may read of the door answers.
//
// A door question is shared when, over the active requirements that ask it, the owner and at least one staff role both do
// the work. Nothing on a shared question is layered, whoever saves and through whichever requirement: every save is
// committed at once (answers.ts). So the owner and staff read the same values and the same revisions there. A staff-only
// question is layered and the owner cannot write it, so the owner needs no revisions for it and reads only what
// `submitterSees` lets the projection show.
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import { sharedDoorQuestions } from '@intake/shared/definitions/doors';
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import type { DoorAnswersState } from '@intake/shared/engine/doors/index';
import { submitterSeesOf } from '@intake/shared/policy/index';
import { requirementQuestionIds } from './committed.ts';
import type { DoorScope } from './scope.ts';
import { statusOf } from './scope.ts';

type SharedDef = Pick<Definition, 'views' | 'questions' | 'doorRequirements'>;

/** The door questions whose saves are committed at once. */
export const sharedQuestionIds = (def: SharedDef): Set<QuestionId> => new Set(sharedDoorQuestions(def).keys());

/**
 * A requirement that shows a shared question but whose `submitterSees` is below `statusAndContent` (lint refuses it; this
 * is the fail-safe if a definition has it anyway): the owner is treated as not allowed to read its answers, and does not
 * write them.
 */
export function ownerCannotRead(def: SharedDef, r: DoorRequirement): boolean {
  if (r.status !== 'active' || submitterSeesOf(r) === 'statusAndContent') return false;
  const shared = sharedQuestionIds(def);
  return requirementQuestionIds(def, r).some((q) => shared.has(q));
}

export const OWNER_CANNOT_READ = 'You are not allowed to see the answers to this IT domain requirement, so you cannot answer it here. Ask the review team.';

/** The value the owner reads for a question: the committed one (staff typing that is not committed stays private, D-41). */
export function ownerValueOf(state: Pick<DoorAnswersState, 'answers' | 'answerMeta' | 'visibleAnswers'>, q: QuestionId): AnswerValue | undefined {
  const v = state.answerMeta[q]?.pendingPublish === true ? state.visibleAnswers[q]?.value : state.answers[q];
  return v === null ? undefined : v;
}

/** What the owner is told of the door answers: the questions of the requirements they work on and may read. */
export function ownerAnswerView(scope: DoorScope): { answers: Record<QuestionId, AnswerValue>; answerRevs: Record<QuestionId, number>; answersVersion: number } {
  const { def, state } = scope;
  const reqs = (def.doorRequirements ?? []).filter((r) => statusOf(scope, r).state !== 'inactive');
  const ids = new Set<QuestionId>();
  for (const r of reqs) if ((r.settings.responsible ?? []).includes('submitter') && statusOf(scope, r).applicable) for (const q of requirementQuestionIds(def, r)) ids.add(q);
  for (const r of reqs) if (ownerCannotRead(def, r)) for (const q of requirementQuestionIds(def, r)) ids.delete(q);
  const answers: Record<QuestionId, AnswerValue> = {};
  const answerRevs: Record<QuestionId, number> = {};
  let answersVersion = 0;
  for (const q of ids) {
    const v = ownerValueOf(state.answers, q);
    if (v !== undefined) answers[q] = v;
    const rev = state.answers.answerRevs[q] ?? 0;
    if (rev > 0) answerRevs[q] = rev;
    answersVersion += rev;
  }
  return { answers, answerRevs, answersVersion };
}
