import { describe, expect, it } from 'vitest';
import type { AnswerValue, Question } from '../../definitions/types.ts';
import { aiCheckPhrase, descriptionHash, presentChecks, validAiChecks, type AiCheckItem } from './index.ts';

const yn = (id: string, extra: Partial<Question> = {}): Question => ({
  id, sectionId: 's', label: `Label of ${id}?`, type: 'singleChoice', groups: [],
  options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }, { id: 'unsure', label: 'Unsure' }],
  ai: { negativeOptions: ['no'] }, ...extra,
});
const text = (id: string, extra: Partial<Question> = {}): Question => ({ id, sectionId: 's', label: id, type: 'longText', groups: [], ...extra });

const DEF = {
  questions: [
    text('t.desc'), text('t.more'), text('t.secret', { aiExcluded: true }),
    yn('q.deal', { cues: { phrases: ['terms of use'], suggests: 'yes' } }),
    yn('q.data'), yn('q.ai'), yn('q.cloud'), yn('q.other'),
  ],
};
const TEXT = 'We will sign the terms of use. A vendor model ranks the results. Patients are not involved.';
const base: Record<string, AnswerValue> = { 't.desc': TEXT, 'q.deal': 'no', 'q.data': 'no', 'q.ai': 'no', 'q.cloud': 'no', 'q.other': 'no' };
const hashOf = (a: Record<string, AnswerValue> = base) => descriptionHash(DEF, a);
const item = (questionId: string, extra: Partial<AiCheckItem> = {}): AiCheckItem => ({
  questionId, answer: 'no', suggested: 'yes', quote: 'A vendor model ranks the results.', sourceQuestionId: 't.desc', descriptionHash: hashOf(), ...extra,
});

describe('descriptionHash', () => {
  it('is stable, and changes when a description answer changes', () => {
    expect(hashOf()).toBe(hashOf({ ...base }));
    expect(hashOf()).not.toBe(hashOf({ ...base, 't.desc': TEXT + ' More.' }));
    expect(hashOf()).not.toBe(hashOf({ ...base, 't.more': 'A second answer.' }));
  });
  it('ignores answers that are not description text (choices, excluded text)', () => {
    expect(hashOf()).toBe(hashOf({ ...base, 'q.ai': 'yes', 't.secret': 'private' }));
  });
});

describe('validAiChecks', () => {
  it('keeps a check while the description and the answer are unchanged', () => {
    expect(validAiChecks(DEF, base, [item('q.ai')])).toHaveLength(1);
  });
  it('drops it when the description changed (the hash differs)', () => {
    expect(validAiChecks(DEF, { ...base, 't.desc': TEXT + ' Edited.' }, [item('q.ai')])).toEqual([]);
  });
  it('drops it when the requester changed the answer, or the answer is no longer the one it challenged', () => {
    expect(validAiChecks(DEF, { ...base, 'q.ai': 'yes' }, [item('q.ai')])).toEqual([]);
    expect(validAiChecks(DEF, { ...base, 'q.ai': 'unsure' }, [item('q.ai')])).toEqual([]);
  });
  it('never keeps a check that would remove a domain, or point to Unsure, or repeat the answer', () => {
    expect(validAiChecks(DEF, base, [item('q.ai', { suggested: 'no' })])).toEqual([]);
    expect(validAiChecks(DEF, base, [item('q.ai', { suggested: 'unsure' })])).toEqual([]);
    expect(validAiChecks(DEF, { ...base, 'q.ai': 'yes' }, [item('q.ai', { answer: 'yes' })])).toEqual([]);
  });
  it('drops an item for a question that does not exist, and repeats of one question', () => {
    expect(validAiChecks(DEF, base, [item('q.nothing')])).toEqual([]);
    expect(validAiChecks(DEF, base, [item('q.ai'), item('q.ai')])).toHaveLength(1);
  });
});

describe('presentChecks', () => {
  it('shows a valid AI check as raised by the AI, with the stable phrase', () => {
    const [c] = presentChecks(DEF, { ...base, 'q.deal': 'yes' }, [item('q.ai')]);
    expect(c).toMatchObject({ questionId: 'q.ai', raisedBy: 'ai', phrase: aiCheckPhrase('q.ai'), answer: 'no', suggested: 'yes', quote: 'A vendor model ranks the results.', sourceQuestionId: 't.desc', negatedNearby: false });
  });
  it('does not duplicate a question the word layer raised: the word check wins', () => {
    const out = presentChecks(DEF, base, [item('q.deal', { quote: 'We will sign the terms of use.' })]);
    expect(out.filter((c) => c.questionId === 'q.deal')).toHaveLength(1);
    expect(out.find((c) => c.questionId === 'q.deal')?.raisedBy).toBe('words');
  });
  it('shows words first and at most 3 in all', () => {
    const out = presentChecks(DEF, base, [item('q.data'), item('q.ai'), item('q.cloud'), item('q.other')]);
    expect(out).toHaveLength(3);
    expect(out[0]?.raisedBy).toBe('words');
    expect(out.slice(1).every((c) => c.raisedBy === 'ai')).toBe(true);
  });
  it('is the word layer alone when there is no AI check', () => {
    expect(presentChecks(DEF, base, []).map((c) => c.raisedBy)).toEqual(['words']);
    expect(presentChecks(DEF, base)).toHaveLength(1);
  });
});
