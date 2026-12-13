// The model's answer format, generated from the pinned definition's questions (ARCH "AI job design").
// Strict-subset JSON Schema: every property is required, no additional properties, and "no answer" is
// expressed as null per question so the model is never forced to guess.
//
// Questions are addressed by short keys (q1, q2, ...) so a question id never has to be a property name;
// the prompt and `keys` map them back.
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { validateAnswer } from '@intake/shared/engine/answers/index';

export interface QuestionKey {
  key: string;
  question: Question;
}

type Schema = Record<string, unknown>;

/** The schema of the `value` the model proposes, per field type. Money and person are simplified on purpose. */
function valueSchema(q: Question): Schema {
  const optionIds = (q.options ?? []).map((o) => o.id);
  switch (q.type) {
    case 'shortText':
    case 'longText':
    case 'person': // a name to look up, nothing else
    case 'approvedSponsor':
      return { type: 'string' };
    case 'number':
      return { type: 'number' };
    case 'money':
      return { type: 'object', additionalProperties: false, required: ['amount'], properties: { amount: { type: 'number' } } };
    case 'moneyRange':
      return {
        type: 'object',
        additionalProperties: false,
        required: ['low', 'high'],
        properties: { low: { type: 'number' }, high: { type: 'number' } },
      };
    case 'table': {
      const columns = q.columns ?? [];
      return {
        type: 'object',
        additionalProperties: false,
        required: ['rows'],
        properties: {
          rows: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: columns.map((c) => c.id),
              properties: Object.fromEntries(columns.map((c) => [c.id, { type: c.type === 'number' ? 'number' : 'string' }])),
            },
          },
        },
      };
    }
    case 'date':
      return { type: 'string', description: 'YYYY-MM-DD' };
    case 'singleChoice':
      return { type: 'string', enum: optionIds };
    case 'multiChoice':
      return {
        type: 'object',
        additionalProperties: false,
        required: ['selected'],
        properties: { selected: { type: 'array', items: { type: 'string', enum: optionIds } } },
      };
    case 'yesNo':
      return { type: 'boolean' };
    case 'yesNoDescribe':
      return { type: 'object', additionalProperties: false, required: ['value', 'describe'], properties: { value: { type: 'boolean' }, describe: { type: 'string' } } };
  }
}

export function toQuestionSchema(questions: readonly Question[]): { schema: Schema; keys: QuestionKey[] } {
  const keys = questions.map((question, i) => ({ key: `q${i + 1}`, question }));
  const properties = Object.fromEntries(
    keys.map(({ key, question }) => [
      key,
      {
        type: ['object', 'null'],
        additionalProperties: false,
        required: ['value', 'quote'],
        properties: { value: valueSchema(question), quote: { type: 'string' } },
      },
    ]),
  );
  return { schema: { type: 'object', additionalProperties: false, required: keys.map((k) => k.key), properties }, keys };
}

export type ModelValue = { ok: true; value: AnswerValue } | { ok: false };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Turns what the model proposed into an answer value, or `{ok:false}` when it does not fit the question. */
export function fromModelValue(q: Question, raw: unknown): ModelValue {
  let value: unknown;
  switch (q.type) {
    case 'shortText':
    case 'longText':
    case 'singleChoice':
    case 'date': {
      if (typeof raw !== 'string') return { ok: false };
      value = raw.trim();
      break;
    }
    case 'person':
    case 'approvedSponsor': {
      if (typeof raw !== 'string') return { ok: false };
      const name = raw.trim();
      if (name === '') return { ok: false };
      // Never an identity from free text: a typed name for the person to look up.
      value = { displayName: name, manual: true };
      break;
    }
    case 'money': {
      if (!isObj(raw) || typeof raw['amount'] !== 'number') return { ok: false };
      value = { amount: raw['amount'], currency: 'USD' };
      break;
    }
    case 'moneyRange': {
      if (!isObj(raw) || typeof raw['low'] !== 'number' || typeof raw['high'] !== 'number') return { ok: false };
      value = { low: raw['low'], high: raw['high'], currency: 'USD' };
      break;
    }
    case 'table': {
      if (!isObj(raw) || !Array.isArray(raw['rows'])) return { ok: false };
      value = { rows: raw['rows'] };
      break;
    }
    case 'yesNoDescribe': {
      if (!isObj(raw) || typeof raw['value'] !== 'boolean') return { ok: false };
      const describe = typeof raw['describe'] === 'string' ? raw['describe'].trim() : '';
      value = describe === '' ? { value: raw['value'] } : { value: raw['value'], describe };
      break;
    }
    case 'multiChoice': {
      if (!isObj(raw) || !Array.isArray(raw['selected'])) return { ok: false };
      value = { selected: raw['selected'] };
      break;
    }
    default:
      value = raw;
  }
  if (typeof value === 'string' && value === '') return { ok: false };
  if (!validateAnswer(q, value).ok) return { ok: false };
  return { ok: true, value: value as AnswerValue };
}
