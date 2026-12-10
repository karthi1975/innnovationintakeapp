import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from './examples.ts';
import { quiet, routing, view } from './fixture.ts';
import type { RoutingExample } from '../../definitions/types.ts';

const withExamples = (examples: RoutingExample[]) => ({ ...view, routing: { ...routing, examples } });
const ex = (o: Partial<RoutingExample> & { id: string }): RoutingExample => ({
  label: o.id, answers: quiet(), expectRouted: [], ...o,
});

describe('runRoutingExamples', () => {
  it('passes matching examples, including decisions and overrides', () => {
    const out = runRoutingExamples(withExamples([
      ex({ id: 'a', answers: { ...quiet(), 'fact.usesAI': true }, expectRouted: ['ai'] }),
      ex({ id: 'b', answers: { ...quiet(), 'fact.estimatedHours': 81 }, expectRouted: ['projectManagement'] }),
      ex({ id: 'c', manualDecisions: { innovation: true }, expectRouted: ['innovation'] }),
      ex({ id: 'd', answers: { ...quiet(), 'fact.usesAI': true }, overrides: { ai: false }, expectRouted: [] }),
      ex({ id: 'e', answers: {}, expectRouted: [], expectUndetermined: ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'ai', 'projectManagement'] }),
    ]));
    expect(out.map((o) => [o.id, o.passed])).toEqual([['a', true], ['b', true], ['c', true], ['d', true], ['e', true]]);
  });

  it('reports a readable diff on failure', () => {
    const [o] = runRoutingExamples(withExamples([
      ex({ id: 'bad', label: 'Bad', answers: { ...quiet(), 'fact.usesAI': true }, expectRouted: ['security'] }),
    ]));
    expect(o!.passed).toBe(false);
    expect(o!.diff.join('\n')).toBe(
      'routed: expected security; got ai\n  expected but not routed: security\n  routed but not expected: ai',
    );
  });

  it('reports an undetermined mismatch', () => {
    const [o] = runRoutingExamples(withExamples([ex({ id: 'u', expectUndetermined: ['ai'] })]));
    expect(o!.passed).toBe(false);
    expect(o!.diff[0]).toBe('undetermined: expected ai; got (none)');
  });

  it('returns [] for no examples', () => {
    expect(runRoutingExamples(withExamples([]))).toEqual([]);
  });
});
