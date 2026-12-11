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

describe('moneyRange and table', () => {
  const range = q({ id: 'r', type: 'moneyRange' });
  const table = q({
    id: 't',
    type: 'table',
    columns: [
      { id: 'name', label: 'Name', type: 'shortText' },
      { id: 'n', label: 'N', type: 'number' },
    ],
    constraints: { maxRows: 3 },
  });

  type Node = { type?: unknown; required?: string[]; additionalProperties?: boolean; properties?: Record<string, Node>; items?: Node };
  // The strict subset: every object lists all its properties as required and forbids extras.
  function strict(n: Node): void {
    if (n.type === 'object' || (Array.isArray(n.type) && n.type.includes('object'))) {
      expect(n.additionalProperties).toBe(false);
      expect([...(n.required ?? [])].sort()).toEqual(Object.keys(n.properties ?? {}).sort());
      for (const c of Object.values(n.properties ?? {})) strict(c);
    }
    if (n.items) strict(n.items);
  }

  it('produces strict-subset schemas', () => {
    const { schema } = toQuestionSchema([range, table]);
    strict(schema as Node);
    const props = (schema as Node).properties!;
    expect(props['q1']!.properties!['value']).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['low', 'high'],
      properties: { low: { type: 'number' }, high: { type: 'number' } },
    });
    const rows = props['q2']!.properties!['value']!.properties!['rows']!;
    expect(rows.type).toBe('array');
    expect(rows.items!.required).toEqual(['name', 'n']);
    expect(rows.items!.properties).toEqual({ name: { type: 'string' }, n: { type: 'number' } });
  });

  it('turns proposals into answers and drops invalid ones', () => {
    expect(fromModelValue(range, { low: 1, high: 2 })).toEqual({ ok: true, value: { low: 1, high: 2, currency: 'USD' } });
    expect(fromModelValue(range, { low: 5, high: 2 }).ok).toBe(false);
    expect(fromModelValue(range, { low: -5, high: 2 }).ok).toBe(false);
    expect(fromModelValue(table, { rows: [{ name: 'A', n: 1 }] })).toEqual({ ok: true, value: { rows: [{ name: 'A', n: 1 }] } });
    expect(fromModelValue(table, { rows: [{ name: 'A', n: 1 }, { name: 'B', n: 2 }, { name: 'C', n: 3 }, { name: 'D', n: 4 }] }).ok).toBe(false);
    expect(fromModelValue(table, { rows: [{ zzz: 'A' }] }).ok).toBe(false);
  });
});
