import type { Definition } from '@intake/shared/definitions/types';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { describe, expect, it } from 'vitest';
import { routedKind } from './view.ts';

const leaf = (answer: string, actual: unknown) => ({ ref: { answer }, op: 'in', operand: ['yes', 'unsure'], actual, result: true });
const submission = (result: Record<string, unknown>) => ({ routing: { results: [{ domain: 'ai', computed: 'routed', trace: [], ...result }], computedAt: '2026-12-01T09:00:00.000Z' } }) as unknown as WorkflowSubmission;
const def = { workflow: { routingConfirmation: 'none' } } as unknown as Definition;

describe('routedKind: the label shown with the reason', () => {
  it('is toCheck when only an Unsure answer routed the domain', () => {
    expect(routedKind(def, submission({ trace: [leaf('route.usesAI', 'unsure')] }), 'ai')).toBe('toCheck');
  });
  it('is needed when a firm answer routed it', () => {
    expect(routedKind(def, submission({ trace: [leaf('route.usesAI', 'yes')] }), 'ai')).toBe('needed');
  });
  it('is alsoNeeded when only the count of other domains routed it', () => {
    expect(routedKind(def, submission({ trace: [{ ref: { fact: 'routing.otherDomainsRouted' }, op: 'gte', operand: 2, actual: 3, result: true }] }), 'ai')).toBe('alsoNeeded');
  });
  it('is changedByHand when the coordinator overrode the rule', () => {
    expect(routedKind(def, submission({ override: { routed: true, reason: 'Needs a look.' } }), 'ai')).toBe('changedByHand');
  });
});

describe('routedKind: other types read as before', () => {
  it('is absent when the requester confirms routing', () => {
    const other = { workflow: {} } as unknown as Definition;
    expect(routedKind(other, submission({ trace: [leaf('x', 'yes')] }), 'ai')).toBeUndefined();
  });
});
