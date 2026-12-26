// The decision form is the one filled in where the decision is taken. A step may also require an earlier form to be complete, and that form
// stays what it is: the requester's answers, covered by every sign-off.
import { describe, expect, it } from 'vitest';
import { DOMAIN_TYPE_DEFINITIONS, INNOVATION_DEFINITION, IT_REQUEST_DEFINITION } from '../../definitions/seed/index.ts';
import type { Definition } from '../../definitions/types.ts';
import { isDecidedStage, isGovernanceStage } from '../../policy/requesterFields.ts';
import { currentAnswersHash, decisionViewIds, signOffQuestionIds } from './index.ts';

const requiring = (...views: string[]): Definition => {
  const d = structuredClone(INNOVATION_DEFINITION);
  d.workflow.transitions.find((t) => t.id === 'recordDecision')!.requires.push(...views.map((viewComplete) => ({ viewComplete })));
  return d;
};

describe('decisionViewIds', () => {
  it.each([INNOVATION_DEFINITION, IT_REQUEST_DEFINITION, ...DOMAIN_TYPE_DEFINITIONS].map((d) => [d.typeId, d] as const))('is the governance decision in %s', (_id, d) => {
    expect(decisionViewIds(d)).toEqual(['governanceDecision']);
  });

  it.each([['round1'], ['round2'], ['infoResponse']])('a governance step that also needs %s complete does not make it the decision', (view) => {
    const d = requiring(view);
    expect(decisionViewIds(d)).toEqual(['governanceDecision']);
    const questions = d.views.find((v) => v.id === view)!.questionIds;
    expect(signOffQuestionIds(d)).toEqual(expect.arrayContaining(questions));
    expect(isGovernanceStage(d, 'governance') && isDecidedStage(d, 'decided')).toBe(true);
  });

  it('so a change to the first form after a sign-off still counts, and the decision still does not', () => {
    const d = requiring('round1');
    const id = d.views.find((v) => v.id === 'round1')!.questionIds.find((q) => d.questions.find((x) => x.id === q)?.type === 'shortText')!;
    const hash = (answers: Record<string, string>) => currentAnswersHash(d, { answers });
    expect(hash({ [id]: 'One' })).not.toBe(hash({ [id]: 'Two' }));
    expect(hash({ [id]: 'One', 'gov.date': '2026-03-31' })).toBe(hash({ [id]: 'One' }));
  });

  it('a step that needs only an earlier form is not a decision', () => {
    const d = structuredClone(INNOVATION_DEFINITION);
    d.workflow.transitions.find((t) => t.id === 'toGovernance')!.requires.push({ viewComplete: 'round1' });
    expect(isGovernanceStage(d, 'domainReview')).toBe(false);
  });
});
