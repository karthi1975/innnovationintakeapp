/** Answers the server already holds (a request that was reopened): what is sent for them, and what the sentence counts. */
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { Definition, Question } from '@intake/shared/definitions/types';
import { describe, expect, it } from 'vitest';
import { answersToSend, governanceViewId } from './decisionForm.ts';
import { decisionSentence } from './restate.ts';

const today = INNOVATION_DEFINITION as unknown as Definition;

/** A version from before D-90 whose conditions box is optional. */
const beforeD90 = (): Definition => {
  const d = structuredClone(today);
  const decision = d.questions.find((q) => q.id === 'gov.decision') as Question;
  decision.options = [
    { id: 'approved', label: 'Approved' },
    { id: 'conditions', label: 'Approved with conditions' },
    { id: 'declined', label: 'Declined' },
  ];
  d.questions.push({
    id: 'gov.conditions',
    sectionId: 'gov',
    label: 'What are the conditions?',
    type: 'longText',
    groups: [],
    visibleWhen: { eq: [{ answer: 'gov.decision' }, 'conditions'] },
  } as unknown as Question);
  const view = d.views.find((v) => v.id === 'governanceDecision')!;
  view.questionIds = [...view.questionIds, 'gov.conditions'];
  return d;
};

describe('answers that are saved already (a request that was reopened)', () => {
  const view = governanceViewId(today);

  it('sends null for a drawn question that has a saved answer and is empty in the form, and nothing for one that is hidden', () => {
    const old = beforeD90();
    const saved = { 'gov.decision': 'conditions', 'gov.conditions': 'Old words.', 'gov.date': '2026-01-01' };
    expect(answersToSend(old, view, { 'gov.body': 'eac', 'gov.decision': 'conditions', 'gov.date': '2026-12-23' }, saved)).toEqual({
      'gov.body': 'eac',
      'gov.decision': 'conditions',
      'gov.conditions': null,
      'gov.date': '2026-12-23',
    });
    expect(answersToSend(old, view, { 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-12-23' }, saved)).toEqual({
      'gov.body': 'eac',
      'gov.decision': 'declined',
      'gov.date': '2026-12-23',
    });
  });

  it('does not count a cleared answer as "one more answer"', () => {
    const answers = { 'gov.body': 'eac', 'gov.decision': 'conditions', 'gov.conditions': null, 'gov.date': '2026-12-23' };
    const sentence = decisionSentence({ definition: beforeD90(), viewId: view, answers, transitions: today.workflow.transitions, submitterName: 'Sam Ortiz' });
    expect(sentence).not.toMatch(/more answer/);
  });
});
