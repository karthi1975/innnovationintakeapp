/** The door answers that are typed and not saved (or whose save failed), as words to copy: "<requirement>: <question>: <answer>" on each line. */
import type { AnswerValue, Question, QuestionId } from '@intake/shared/definitions/types';
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { RefObject } from 'react';
import { useHoldWords } from '../reviewer/useHoldWords.ts';

const asText = (v: AnswerValue | undefined): string => (v === undefined ? '(cleared)' : typeof v === 'string' ? v : Array.isArray(v) ? v.join(', ') : JSON.stringify(v));

export function heldAnswers(
  requirement: string,
  unsaved: ReadonlySet<QuestionId>,
  failed: ReadonlySet<QuestionId>,
  typed: Readonly<Record<QuestionId, AnswerValue | undefined>>,
  byId: ReadonlyMap<QuestionId, Question>,
): string {
  return [...new Set([...unsaved, ...failed])]
    .filter((id) => id in typed)
    .map((id) => `${requirement}: ${byId.get(id)?.label ?? id}: ${asText(typed[id])}`)
    .join('\n');
}

/** The door's panel keeps its unsaved answers with the page's word store (see `useHoldWords`). */
export function useHoldDoorAnswers(
  requirement: DoorRequirementView,
  unsaved: RefObject<Set<QuestionId>>,
  failed: RefObject<Set<QuestionId>>,
  typed: RefObject<Record<QuestionId, AnswerValue | undefined>>,
  byId: ReadonlyMap<QuestionId, Question>,
): () => void {
  return useHoldWords(`door:${requirement.requirementId}`, () => heldAnswers(requirement.label, unsaved.current, failed.current, typed.current, byId));
}
