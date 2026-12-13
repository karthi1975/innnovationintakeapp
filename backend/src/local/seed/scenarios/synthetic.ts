export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Made-up but valid answers for any question, chosen from the question's own type and limits, so a seed (or a
// test) can fill a whole form from the definition without naming its questions. Nothing here describes a real
// person, system or patient.
import type { AnswerValue, Definition, Question, QuestionId } from '@intake/shared/definitions/types';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';

const clamp = (n: number, q: Question): number => Math.min(Math.max(n, q.constraints?.min ?? Number.NEGATIVE_INFINITY), q.constraints?.max ?? Number.POSITIVE_INFINITY);

export function syntheticAnswer(q: Question): AnswerValue {
  switch (q.type) {
    case 'shortText':
      return 'Synthetic short answer.'.slice(0, q.constraints?.maxLength ?? 300);
    case 'longText':
      return 'A made-up answer written for sample data. It describes no real person, system or patient.';
    case 'number':
      return clamp(10, q);
    case 'money':
      return { amount: clamp(5000, q), currency: 'USD' };
    case 'date':
      return '2026-03-31';
    case 'singleChoice':
      return q.options?.[0]?.id ?? '';
    case 'multiChoice':
      return { selected: q.options?.[0] ? [q.options[0].id] : [] };
    case 'yesNo':
      return false;
    case 'yesNoDescribe':
      return { value: false };
    case 'person':
      return { displayName: 'Pat Example', manual: true };
    case 'approvedSponsor':
      return sampleSponsorAnswer('morgan-ellis');
    case 'moneyRange':
      return { low: clamp(1000, q), high: clamp(5000, q), currency: 'USD' };
    case 'table':
      return { rows: [] };
  }
}

/**
 * Valid answers for every question of a view. `overrides` replace the generated value; ids in `skip` are left
 * out (e.g. a question whose carried-forward proposal the BA should confirm instead).
 */
export function syntheticAnswers(def: Pick<Definition, 'views' | 'questions'>, viewId: string, overrides: Record<QuestionId, AnswerValue> = {}, skip: readonly QuestionId[] = []): Record<QuestionId, AnswerValue> {
  const view = def.views.find((v) => v.id === viewId);
  if (!view) throw new Error(`view "${viewId}" is not in the definition`);
  const out: Record<QuestionId, AnswerValue> = {};
  for (const id of view.questionIds) {
    if (skip.includes(id)) continue;
    const q = def.questions.find((x) => x.id === id);
    if (q) out[id] = overrides[id] ?? syntheticAnswer(q);
  }
  for (const [id, v] of Object.entries(overrides)) if (view.questionIds.includes(id) && !skip.includes(id)) out[id] = v;
  return out;
}
