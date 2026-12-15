import { describe, expect, it } from 'vitest';
import type { Definition } from '@intake/shared/definitions/types';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { extraBlockReasons } from './guards.ts';
import { NOT_CONFIRMED } from './routingState.ts';

const def = { questions: [], domains: [], routing: { derivedFacts: [], examples: [], rules: [] } } as unknown as Definition;
const ws = { answers: {}, extra: {} } as unknown as WorkflowSubmission;
const opens = { effects: ['openDomainReviews' as const] };

describe('extraBlockReasons: routing confirmation', () => {
  it('blocks opening domain review until routing is confirmed when the definition says nothing', () => {
    expect(extraBlockReasons(def, ws, opens)).toEqual([NOT_CONFIRMED]);
  });
  it("'required' is the same as absent", () => {
    const d = { ...def, workflow: { routingConfirmation: 'required' } } as unknown as Definition;
    expect(extraBlockReasons(d, ws, opens)).toEqual([NOT_CONFIRMED]);
  });
  it("'none' removes the confirmation block", () => {
    const d = { ...def, workflow: { routingConfirmation: 'none' } } as unknown as Definition;
    expect(extraBlockReasons(d, ws, opens)).toEqual([]);
  });
  it('a transition that does not open reviews is never blocked', () => {
    expect(extraBlockReasons(def, ws, {})).toEqual([]);
  });
});
