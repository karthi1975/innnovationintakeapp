import { describe, expect, it } from 'vitest';
import type { Question } from '@intake/shared/definitions/types';
import { fromModelValue, toQuestionSchema } from '../../src/ai/jsonSchema.ts';

const q = (over: Partial<Question> & Pick<Question, 'id' | 'type'>): Question => ({ sectionId: 's', label: over.id, groups: [1], ...over });

const QUESTIONS: Question[] = [
  q({ id: 'a.short', type: 'shortText' }),
  q({ id: 'a.yes', type: 'yesNo' }),
  q({ id: 'a.choice', type: 'singleChoice', options: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }] }),
  q({ id: 'a.multi', type: 'multiChoice', options: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }] }),
  q({ id: 'a.person', type: 'person' }),
];

describe('toQuestionSchema', () => {
  const { schema, keys } = toQuestionSchema(QUESTIONS);

  it('uses the strict subset: every property required, no additional properties, nullable per question', () => {
    expect(schema['type']).toBe('object');
    expect(schema['additionalProperties']).toBe(false);
    expect(schema['required']).toEqual(['q1', 'q2', 'q3', 'q4', 'q5']);
    const props = schema['properties'] as Record<string, { type: string[]; required: string[]; additionalProperties: boolean; properties: Record<string, unknown> }>;
    for (const k of Object.keys(props)) {
      expect(props[k]!.type).toEqual(['object', 'null']);
      expect(props[k]!.additionalProperties).toBe(false);
      expect(props[k]!.required).toEqual(['value', 'quote']);
    }
    expect(props['q3']!.properties['value']).toEqual({ type: 'string', enum: ['x', 'y'] });
  });

  it('maps the short keys back to question ids in order', () => {
    expect(keys.map((k) => [k.key, k.question.id])).toEqual([['q1', 'a.short'], ['q2', 'a.yes'], ['q3', 'a.choice'], ['q4', 'a.multi'], ['q5', 'a.person']]);
  });
});

describe('fromModelValue', () => {
  it('turns model values into answer values and checks the shape with the shared engine', () => {
    expect(fromModelValue(QUESTIONS[0]!, ' A title ')).toEqual({ ok: true, value: 'A title' });
    expect(fromModelValue(QUESTIONS[1]!, true)).toEqual({ ok: true, value: true });
    expect(fromModelValue(QUESTIONS[2]!, 'x')).toEqual({ ok: true, value: 'x' });
    expect(fromModelValue(QUESTIONS[3]!, { selected: ['x', 'y'] })).toEqual({ ok: true, value: { selected: ['x', 'y'] } });
  });

  it('drops wrong shapes and unknown options', () => {
    expect(fromModelValue(QUESTIONS[1]!, 'yes').ok).toBe(false);
    expect(fromModelValue(QUESTIONS[2]!, 'z').ok).toBe(false);
    expect(fromModelValue(QUESTIONS[3]!, { selected: ['q'] }).ok).toBe(false);
    expect(fromModelValue(QUESTIONS[0]!, 42).ok).toBe(false);
    expect(fromModelValue(QUESTIONS[0]!, '   ').ok).toBe(false);
  });

  it('proposes a person only as a typed name, never an id or an email', () => {
    expect(fromModelValue(QUESTIONS[4]!, 'Pat Example')).toEqual({ ok: true, value: { displayName: 'Pat Example', manual: true } });
    expect(fromModelValue(QUESTIONS[4]!, { displayName: 'Pat', oid: 'abc', mail: 'p@x.test' }).ok).toBe(false);
    expect(fromModelValue(QUESTIONS[4]!, '').ok).toBe(false);
  });
});
