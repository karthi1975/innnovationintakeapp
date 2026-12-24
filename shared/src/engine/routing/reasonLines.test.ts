// `routedReasonLines`: one line per held reason, sent only when the lines joined are exactly the stored sentence (T21).
import { describe, expect, it } from 'vitest';
import type { Condition, RoutingDefinition } from '../../definitions/types.ts';
import { computeRouting } from './route.ts';
import { labelMapsOf, routedReasonLines } from './reasons.ts';
import type { DomainRoutingResult, RoutingDefinitionView } from './types.ts';

const opts = [
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
  { id: 'unsure', label: 'Unsure' },
];
const yesOrUnsure = (id: string, label: string): Condition => ({ label, in: [{ answer: id }, ['yes', 'unsure']] });
const routing: RoutingDefinition = {
  derivedFacts: [],
  examples: [],
  rules: [
    { domain: 'sec', mode: 'computed', pass: 1, when: { any: [yesOrUnsure('q.a', 'First held'), yesOrUnsure('q.b', 'Second held'), yesOrUnsure('q.c', 'Third held')] }, reason: 'r', reasonNotRouted: 'n', source: 't' },
    { domain: 'one', mode: 'computed', pass: 1, when: yesOrUnsure('q.a', 'Only held'), reason: 'r', reasonNotRouted: 'n', source: 't' },
  ],
};
const view = (label = 'Question A'): RoutingDefinitionView => ({
  domains: [{ id: 'sec', label: 'Security' }, { id: 'one', label: 'One' }],
  questions: [
    { id: 'q.a', label, options: opts },
    { id: 'q.b', label: 'Question B', options: opts },
    { id: 'q.c', label: 'Question C', options: opts },
  ],
  routing,
  workflow: { routingConfirmation: 'none' },
});
const run = (answers: Record<string, string>, v = view()): DomainRoutingResult => computeRouting(v, { answers }).results.find((r) => r.domain === 'sec')!;
const lines = (r: DomainRoutingResult, v = view()) => {
  const { labels, optionLabels } = labelMapsOf(v);
  return routedReasonLines(r, labels, optionLabels);
};

describe('routedReasonLines', () => {
  it('gives one line per held rule that, joined with a space, equal the stored sentence', () => {
    const r = run({ 'q.a': 'yes', 'q.b': 'unsure', 'q.c': 'yes' });
    const got = lines(r)!;
    expect(got).toHaveLength(3);
    expect(got.join(' ')).toBe(r.finalReason);
    expect(got[0]).toContain('First held');
  });

  it('is absent when only one rule held, when it did not route, or for another request type', () => {
    expect(lines(run({ 'q.a': 'yes', 'q.b': 'no', 'q.c': 'no' }))).toBeUndefined();
    expect(lines(run({ 'q.a': 'no', 'q.b': 'no', 'q.c': 'no' }))).toBeUndefined();
    const { workflow: _w, ...other } = view();
    void _w;
    expect(lines(run({ 'q.a': 'yes', 'q.b': 'yes', 'q.c': 'yes' }, other), other)).toBeUndefined();
  });

  it('is absent for a decision by hand or an AI add, which have their own sentence', () => {
    const base = computeRouting(view(), { answers: { 'q.a': 'yes', 'q.b': 'yes', 'q.c': 'yes' }, overrides: { sec: { routed: true, reason: 'Because.', by: 'Bea', at: 't', source: 'ba' } as never } }).results.find((r) => r.domain === 'sec')!;
    expect(lines(base)).toBeUndefined();
  });

  it('is absent when a label changed after the sentence was stored', () => {
    const stored = run({ 'q.a': 'yes', 'q.b': 'yes', 'q.c': 'yes' });
    const { labels, optionLabels } = labelMapsOf(view('Renamed question'));
    expect(routedReasonLines(stored, labels, optionLabels)).toBeUndefined();
  });
});
