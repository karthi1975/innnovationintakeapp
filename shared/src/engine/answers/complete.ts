import type { Definition, QuestionId } from '../../definitions/types.ts';
import { isRequired, resolveVisibility, type EffectiveOptions } from './effective.ts';
import type { AnswerMap, FollowUpQuestion, MissingItem, ValidationResult, ViewCompleteness } from './types.ts';
import { isAnswered } from './value.ts';
import { sponsorProblem } from './sponsor.ts';
import { isFollowUpId, validateAnswer, validateFollowUpAnswer } from './validate.ts';

/**
 * Every visible required question in the view has a valid answer. Unconfirmed carried values are not
 * answers, so they do not count. Throws only for a view id that is not in the definition (a linted
 * definition never causes this).
 */
export function viewComplete(
  def: Pick<Definition, 'questions' | 'views'>,
  viewId: string,
  answers: AnswerMap,
  opts: EffectiveOptions = {},
): ViewCompleteness {
  const view = def.views.find((v) => v.id === viewId);
  if (!view) throw new Error(`View "${viewId}" is not in this definition.`);
  const { visible, answers: effective } = resolveVisibility(def, answers, opts);
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const missing: MissingItem[] = [];
  for (const id of view.questionIds) {
    const q = byId.get(id);
    if (!q || !visible.has(id)) continue;
    const v = effective[id];
    if (isAnswered(v)) {
      const r = validateAnswer(q, v);
      if (!r.ok) missing.push({ questionId: id, label: q.label, reason: 'invalid', message: r.message });
      else if (opts.sponsors !== undefined) {
        const problem = sponsorProblem(q, v, opts.sponsors);
        if (problem !== undefined) missing.push({ questionId: id, label: q.label, reason: 'invalid', message: problem, immediate: true });
      }
    } else if (isRequired(q, effective, opts)) {
      missing.push({ questionId: id, label: q.label, reason: 'unanswered', message: `Answer "${q.label}" to continue.` });
    }
  }
  return { complete: missing.length === 0, missing };
}

/**
 * Shape-check a whole answer map: visible definition questions against their type, `fu.*` ids against
 * the matching follow-up's own type. Hidden answers are skipped. Unknown ids are reported.
 */
export function validateAnswers(
  def: Pick<Definition, 'questions'>,
  answers: AnswerMap,
  followUps: readonly FollowUpQuestion[] = [],
  opts: EffectiveOptions = {},
): Record<QuestionId, string> {
  const { visible } = resolveVisibility(def, answers, opts);
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const fus = new Map(followUps.map((f) => [f.id, f] as const));
  const errors: Record<QuestionId, string> = {};
  for (const [id, value] of Object.entries(answers)) {
    if (value === undefined) continue;
    let r: ValidationResult;
    if (isFollowUpId(id)) {
      const fu = fus.get(id);
      r = fu ? validateFollowUpAnswer(fu, value) : { ok: false, message: 'This follow-up question is not part of this request. Reload the page.' };
    } else {
      const q = byId.get(id);
      if (!q) r = { ok: false, message: 'This question is not part of this form. Reload the page.' };
      else if (!visible.has(id)) continue;
      else r = validateAnswer(q, value);
    }
    if (!r.ok) errors[id] = r.message;
  }
  return errors;
}
