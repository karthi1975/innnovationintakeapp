import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { describe, expect, it } from 'vitest';
import { requestAnswers } from './requestAnswers.ts';

const q = (id: string, label: string, type: Question['type'], extra: Partial<Question> = {}): Question =>
  ({ id, sectionId: 's', label, type, groups: [], ...extra }) as Question;

describe('requestAnswers', () => {
  const questions = [
    q('q.problem', 'What problem?', 'longText'),
    q('q.budget', 'Budget?', 'money'),
    q('q.owner', 'Owner?', 'person'),
    q('q.names', 'Names?', 'longText', { aiExcluded: true }),
    q('q.sponsor', 'Sponsor?', 'approvedSponsor'),
    q('q.empty', 'Anything else?', 'longText'),
  ];
  const answers: Record<string, AnswerValue | undefined> = {
    'q.problem': 'Nurses spend hours phoning.',
    'q.budget': { amount: 1500 } as AnswerValue,
    'q.owner': { displayName: 'A Person' } as AnswerValue,
    'q.names': 'A, B and C',
  };

  it('lists every question in reading order, answered or not', () => {
    expect(requestAnswers(questions, answers).map((a) => a.questionId)).toEqual(['q.problem', 'q.budget', 'q.owner', 'q.names', 'q.sponsor', 'q.empty']);
  });

  it('gives the text as the page draws it, and the form the server checked quotes against', () => {
    const [problem, budget] = requestAnswers(questions, answers);
    expect(problem).toEqual({ questionId: 'q.problem', label: 'What problem?', text: 'Nurses spend hours phoning.', serverText: 'Nurses spend hours phoning.' });
    expect(budget?.serverText).toBe('$1,500');
    expect(budget?.text).not.toBe('');
  });

  it('gives empty text for an unanswered question, so the words in it are "gone" and not "not shown"', () => {
    const empty = requestAnswers(questions, answers).find((a) => a.questionId === 'q.empty');
    expect(empty).toMatchObject({ text: '', serverText: '' });
  });

  it('marks the answers the AI never reads: people, the sponsor and aiExcluded', () => {
    const flags = Object.fromEntries(requestAnswers(questions, answers).map((a) => [a.questionId, a.aiExcluded === true]));
    expect(flags).toEqual({ 'q.problem': false, 'q.budget': false, 'q.owner': true, 'q.names': true, 'q.sponsor': true, 'q.empty': false });
  });
});
