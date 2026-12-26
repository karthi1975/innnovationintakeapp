/**
 * What the reply page holds besides the questions asked (D-101, Y1). The server's step `respondInfo` needs round 1 whole (`viewComplete` of
 * `round1`, the same shared function used here, never a copy of its rule), so a question that an asked answer opens, or that was already missing,
 * must be on the page or Send would look ready and be refused for a question the person cannot see.
 *  - Taken once when the page opens (`atOpen`): which questions were visible, answered and missing.
 *  - A question already answered and visible then, and not asked, is never shown.
 *  - Any other question of round 1 is a candidate (`extrasOf`); it is shown while it is visible and was missing then, was hidden then (an answer
 *    opened it), or is missing now; once shown it stays shown while it is visible (`stuck`), so it does not vanish at the first letter.
 *  - Each shown question stands directly under the asked question that opened it (a chain too); one without such a question stands before the reply.
 */
import type { Question, QuestionId } from '@intake/shared/definitions/types';
import { isAnswered, resolveVisibility, viewComplete } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { collectRefs } from '@intake/shared/engine/condition/index';
import type { FormDefinition } from '../../components/renderer/types.ts';

export const ROUND1 = 'round1';

export interface AtOpen {
  visible: ReadonlySet<QuestionId>;
  answered: ReadonlySet<QuestionId>;
  /** What the server's own check names as missing for round 1 (unanswered or not valid). */
  missing: ReadonlySet<QuestionId>;
}

export function atOpen(def: FormDefinition, answers: AnswerMap): AtOpen {
  const { visible, answers: effective } = resolveVisibility(def, answers);
  return {
    visible,
    answered: new Set(def.questions.filter((q) => isAnswered(effective[q.id])).map((q) => q.id)),
    missing: new Set(viewComplete(def, ROUND1, answers).missing.map((m) => m.questionId)),
  };
}

/** The questions of round 1, not asked, that the page may have to show: all but those already answered, valid and visible when it opened. */
export function extrasOf(def: FormDefinition, asked: readonly QuestionId[], open: AtOpen): QuestionId[] {
  const ids = def.views.find((v) => v.id === ROUND1)?.questionIds ?? [];
  return ids.filter((id) => !asked.includes(id) && !(open.visible.has(id) && open.answered.has(id) && !open.missing.has(id)));
}

/** Which extras stand on the page now. `stuck` are the ones shown before. */
export function shownExtras(def: FormDefinition, viewId: string, extras: readonly QuestionId[], open: AtOpen, answers: AnswerMap, stuck: ReadonlySet<QuestionId>): Set<QuestionId> {
  const { visible } = resolveVisibility(def, answers);
  const missing = new Set(viewComplete(def, viewId, answers).missing.map((m) => m.questionId));
  return new Set(extras.filter((id) => visible.has(id) && (missing.has(id) || stuck.has(id) || open.missing.has(id) || !open.visible.has(id))));
}

const refsOf = (q: Question): QuestionId[] =>
  [q.visibleWhen, typeof q.required === 'object' ? q.required : undefined].flatMap((c) => (c ? collectRefs(c).flatMap((r) => ('answer' in r ? [r.answer] : [])) : []));

/**
 * The order of the page: each asked question followed by what it opened (depth first), then the follow-ups, then the shown questions that no asked
 * question opened, then the reply.
 */
export function pageOrder(def: FormDefinition, asked: readonly QuestionId[], shown: ReadonlySet<QuestionId>, after: readonly QuestionId[], last: QuestionId): QuestionId[] {
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const onPage = new Set<QuestionId>([...asked, ...shown]);
  const children = new Map<QuestionId, QuestionId[]>();
  const parented = new Set<QuestionId>();
  for (const id of shown) {
    const parent = refsOf(byId.get(id)!).find((r) => r !== id && onPage.has(r));
    if (parent !== undefined) {
      children.set(parent, [...(children.get(parent) ?? []), id]);
      parented.add(id);
    }
  }
  const out: QuestionId[] = [];
  const walk = (id: QuestionId, seen: Set<QuestionId>): void => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
    for (const c of children.get(id) ?? []) walk(c, seen);
  };
  const seen = new Set<QuestionId>();
  for (const a of asked) walk(a, seen);
  out.push(...after);
  // Shown, and opened by nothing on the page (or by a cycle): before the reply.
  for (const id of shown) if (!seen.has(id)) out.push(id);
  out.push(last);
  return out;
}
