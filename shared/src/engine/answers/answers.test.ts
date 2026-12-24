import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Definition, Question } from '../../definitions/types.ts';
import {
  answersHash,
  carriedValues,
  effectiveAnswers,
  isAnswered,
  sameValue,
  validateAnswer,
  validateAnswers,
  validateFollowUpAnswer,
  viewComplete,
  visibleAnswerValues,
  type FollowUpQuestion,
} from './index.ts';

const opts = [
  { id: 'a', label: 'A' },
  { id: 'other', label: 'Other', allowsOtherText: true },
];
const TBL = {
  columns: [
    { id: 'name', label: 'Name', type: 'shortText', maxLength: 10 },
    { id: 'cost', label: 'Cost', type: 'number' },
  ],
  constraints: { maxRows: 2 },
};
const q = (type: string, extra: object = {}) => ({ label: 'Q', type, ...extra });

describe('validateAnswer: shapes and plain-language messages', () => {
  const cases: [string, object, unknown, string | null][] = [
    ['shortText', {}, 'hello', null],
    ['shortText', {}, 42, 'Enter your answer as text.'],
    ['shortText', { constraints: { maxLength: 5 } }, 'abcdefg', 'This answer is 2 characters too long (limit 5). Shorten it.'],
    ['longText', {}, 'x'.repeat(20001), 'This answer is 1 characters too long (limit 20000). Shorten it.'],
    ['number', { constraints: { min: 1, max: 10, unit: 'hours' } }, 5, null],
    ['number', {}, '5', 'Enter a number, for example 12 or 3.5.'],
    ['number', {}, Number.NaN, 'Enter a number, for example 12 or 3.5.'],
    ['number', { constraints: { min: 1, unit: 'hours' } }, 0, 'The number must be 1 hours or more. Enter a larger number.'],
    ['number', { constraints: { max: 10 } }, 11, 'The number must be 10 or less. Enter a smaller number.'],
    ['money', {}, { amount: 100, currency: 'USD' }, null],
    ['money', {}, 100, 'Enter an amount in dollars, for example 2500.'],
    ['money', {}, { amount: 100, currency: 'EUR' }, 'Amounts are in US dollars (USD). Enter the amount in dollars.'],
    ['money', {}, { amount: -1, currency: 'USD' }, 'The amount cannot be negative. Enter 0 or more.'],
    ['money', { constraints: { max: 50 } }, { amount: 100, currency: 'USD' }, 'The amount must be 50 or less. Enter a smaller number.'],
    ['moneyRange', {}, { low: 100, high: 200, currency: 'USD' }, null],
    ['moneyRange', {}, { low: 200, high: 200, currency: 'USD' }, null],
    ['moneyRange', {}, { low: 300, high: 200, currency: 'USD' }, 'The low amount is higher than the high amount. Swap them or lower the low amount.'],
    ['moneyRange', {}, { low: -1, high: 200, currency: 'USD' }, 'Amounts cannot be negative. Enter 0 or more.'],
    ['moneyRange', {}, { low: 1, high: 2 }, 'Amounts are in US dollars (USD). Enter the amounts in dollars.'],
    ['moneyRange', {}, { low: 1 }, 'Enter a low and a high amount in dollars, for example 2500 and 4000.'],
    ['moneyRange', {}, 5, 'Enter a low and a high amount in dollars, for example 2500 and 4000.'],
    ['approvedSponsor', {}, { sponsorId: 's1', displayName: 'A B', mail: 'a.b@example.org', title: 'T', department: 'D' }, null],
    ['approvedSponsor', {}, { displayName: 'A B', manual: true }, null],
    ['approvedSponsor', {}, { sponsorId: '', displayName: 'A B' }, 'The sponsor details are not valid. Choose the sponsor from the list again.'],
    ['approvedSponsor', {}, { sponsorId: 5, displayName: 'A B' }, 'The sponsor details are not valid. Choose the sponsor from the list again.'],
    ['approvedSponsor', {}, { sponsorId: 's1', displayName: 'A B', title: 3 }, 'The sponsor details are not valid. Choose the sponsor from the list again.'],
    ['approvedSponsor', {}, { sponsorId: 's1', displayName: ' ' }, "Enter the person's name."],
    ['approvedSponsor', {}, 'A B', "Enter the person's name."],
    ['table', TBL, { rows: [{ name: 'A', cost: 3 }] }, null],
    ['table', TBL, { rows: [] }, null],
    ['table', TBL, { rows: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] }, 'This table has 3 rows but allows 2. Remove 1 row.'],
    ['table', TBL, { rows: [{ nope: 'A' }] }, 'Row 1 has a column this table does not have. Remove it.'],
    ['table', TBL, { rows: [{ name: 'A' }, { name: 'abcdefghijk' }] }, 'Row 2, Name: this is 1 characters too long (limit 10). Shorten it.'],
    ['table', TBL, { rows: [{ cost: 'x' }] }, 'Row 1, Cost: enter a number, for example 12 or 3.5.'],
    ['table', TBL, { rows: [{ name: 5 }] }, 'Row 1, Name: enter text.'],
    ['table', TBL, [], 'Enter the table as a list of rows.'],
    ['date', {}, '2026-02-28', null],
    ['date', {}, '2026-02-30', 'Enter a real date as year-month-day, for example 2026-03-31.'],
    ['date', {}, '31/03/2026', 'Enter a real date as year-month-day, for example 2026-03-31.'],
    ['singleChoice', { options: opts }, 'a', null],
    ['singleChoice', { options: opts }, 'zzz', 'That choice is not one of the options. Choose one from the list.'],
    ['singleChoice', { options: opts }, 3, 'Choose one of the options.'],
    ['multiChoice', { options: opts }, { selected: ['a', 'other'], other: 'text' }, null],
    ['multiChoice', { options: opts }, { selected: [] }, null],
    ['multiChoice', { options: opts }, { selected: 'a' }, 'Choose one or more of the options.'],
    ['multiChoice', { options: opts }, { selected: ['a', 'a'] }, 'An option is selected twice. Select each option once.'],
    ['multiChoice', { options: opts }, { selected: ['nope'] }, 'One selected choice is not one of the options. Choose from the list.'],
    [
      'multiChoice',
      { options: opts },
      { selected: ['a'], other: 'x' },
      'Details were entered for "other" but no option that takes details is selected. Select it or clear the details.',
    ],
    ['yesNo', {}, false, null],
    ['yesNo', {}, 'no', 'Choose Yes or No.'],
    ['yesNoDescribe', {}, { value: false, describe: 'why' }, null],
    ['yesNoDescribe', {}, { describe: 'why' }, 'Choose Yes or No.'],
    ['yesNoDescribe', {}, { value: true, describe: 5 }, 'Write the description as text.'],
    ['person', {}, { displayName: 'Sam', manual: true }, null],
    ['person', {}, { displayName: '  ' }, "Enter the person's name."],
    ['person', {}, 'Sam', "Enter the person's name."],
    ['person', {}, { displayName: 'Sam', manual: false }, "The person's details are not valid. Search for the person again."],
  ];
  it.each(cases)('%s %j -> %s', (type, extra, value, message) => {
    const r = validateAnswer(q(type, extra), value);
    if (message === null) expect(r).toEqual({ ok: true });
    else expect(r).toEqual({ ok: false, message });
  });

  it('unanswered is valid here, and No is an answer distinct from unanswered', () => {
    expect(validateAnswer(q('yesNo'), undefined)).toEqual({ ok: true });
    expect(isAnswered(false)).toBe(true);
    expect(isAnswered(undefined)).toBe(false);
    expect(isAnswered({ value: false })).toBe(true);
    expect(isAnswered('  ')).toBe(false);
    expect(isAnswered({ selected: [] })).toBe(false);
    expect(isAnswered({ low: 0, high: 5, currency: 'USD' })).toBe(true);
    expect(isAnswered({ rows: [] })).toBe(false);
    expect(isAnswered({ rows: [{ name: ' ' }] })).toBe(false);
    expect(isAnswered({ rows: [{ name: 'A' }] })).toBe(true);
  });

  it('sameValue handles moneyRange and table', () => {
    expect(sameValue({ low: 1, high: 2, currency: 'USD' }, { currency: 'USD', high: 2, low: 1 })).toBe(true);
    expect(sameValue({ low: 1, high: 2, currency: 'USD' }, { low: 1, high: 3, currency: 'USD' })).toBe(false);
    expect(sameValue({ rows: [{ a: 'x', b: 1 }] }, { rows: [{ b: 1, a: 'x' }] })).toBe(true);
    expect(sameValue({ rows: [{ a: 'x' }, { a: 'y' }] }, { rows: [{ a: 'y' }, { a: 'x' }] })).toBe(false);
    expect(sameValue({ rows: [] }, { rows: [{ a: 'x' }] })).toBe(false);
  });

  it('unknown field type gets a message', () => {
    expect(validateAnswer(q('hologram'), 1)).toEqual({ ok: false, message: 'This question has an unknown answer type. Tell the intake team.' });
  });
});

const base = { section: 's', groups: [] as number[] };
function mk(id: string, extra: Partial<Question> = {}): Question {
  return { id, sectionId: base.section, label: `Label ${id}`, type: 'yesNo', groups: base.groups, ...extra };
}
function defOf(questions: Question[], viewIds = questions.map((x) => x.id)): Definition {
  return {
    typeId: 't',
    version: 1,
    sections: [],
    questions,
    views: [{ id: 'v', title: 'V', questionIds: viewIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }],
    domains: [],
    routing: { rules: [], derivedFacts: [], examples: [] },
    workflow: { initial: 'x', stages: [], transitions: [] },
    rubrics: [],
    aiTasks: [],
  };
}

describe('effective answers', () => {
  const def = defOf([
    mk('trigger'),
    mk('child', { type: 'shortText', visibleWhen: { isTrue: { answer: 'trigger' } } }),
    mk('grandchild', { type: 'shortText', visibleWhen: { answered: { answer: 'child' } } }),
  ]);
  const stored = { trigger: false, child: 'kept', grandchild: 'also kept' };

  it('retains hidden answers in storage but excludes them, and restores on flip back', () => {
    expect(effectiveAnswers(def, stored)).toEqual({ trigger: false });
    expect(stored.child).toBe('kept');
    expect(effectiveAnswers(def, { ...stored, trigger: true })).toEqual({ trigger: true, child: 'kept', grandchild: 'also kept' });
  });

  it('a hidden answer cannot keep another question visible (order-evaluated)', () => {
    // grandchild depends on child's answer; child is hidden, so grandchild is hidden too.
    expect(effectiveAnswers(def, stored)).not.toHaveProperty('grandchild');
  });

  it('unknown visibility (trigger unanswered) hides', () => {
    expect(effectiveAnswers(def, { child: 'x' })).toEqual({});
  });

  it('visibleAnswerValues flattens the D-41 layer', () => {
    expect(visibleAnswerValues({ a: { value: 'x' }, b: undefined })).toEqual({ a: 'x' });
  });
});

describe('viewComplete', () => {
  const def = defOf([
    mk('flag'),
    mk('detail', { type: 'longText', required: true, visibleWhen: { isTrue: { answer: 'flag' } } }),
    mk('always', { type: 'shortText', required: true }),
    mk('cond', { type: 'shortText', required: { isTrue: { answer: 'flag' } } }),
    mk('opt', { type: 'number', constraints: { max: 5 } }),
  ]);

  it('lists visible required questions that lack an answer, with labels', () => {
    const r = viewComplete(def, 'v', { flag: true });
    expect(r.complete).toBe(false);
    expect(r.missing.map((m) => [m.questionId, m.label, m.reason])).toEqual([
      ['detail', 'Label detail', 'unanswered'],
      ['always', 'Label always', 'unanswered'],
      ['cond', 'Label cond', 'unanswered'],
    ]);
    expect(r.missing[0]?.message).toBe('Answer "Label detail" to continue.');
  });

  it('hidden required questions are not required; No counts as answered', () => {
    expect(viewComplete(def, 'v', { flag: false, always: 'x' })).toEqual({ complete: true, missing: [] });
  });

  it('an invalid answer is reported with its message', () => {
    const r = viewComplete(def, 'v', { flag: false, always: 'x', opt: 9 });
    expect(r.missing).toEqual([
      { questionId: 'opt', label: 'Label opt', reason: 'invalid', message: 'The number must be 5 or less. Enter a smaller number.' },
    ]);
  });

  it('a hidden answer does not satisfy anything and throws only on an unknown view', () => {
    expect(viewComplete(def, 'v', { flag: false, always: 'x', detail: 'hidden' }).complete).toBe(true);
    expect(() => viewComplete(def, 'nope', {})).toThrow('View "nope" is not in this definition.');
  });

  it('flag unanswered: unknown required condition means not required', () => {
    expect(viewComplete(def, 'v', { always: 'x' }).complete).toBe(true);
  });
});

describe('viewComplete with sponsor facts', () => {
  const def = defOf([mk('sp', { type: 'approvedSponsor', required: true })]);
  const ok = { sponsorId: 's1', displayName: 'A B' };
  it('behaves as before without facts', () => {
    expect(viewComplete(def, 'v', { sp: { sponsorId: 'gone', displayName: 'A B' } }).complete).toBe(true);
  });
  it('reports an inactive sponsor as invalid with the rule message', () => {
    const r = viewComplete(def, 'v', { sp: ok }, { sponsors: { activeIds: [], directoryAllowed: false } });
    expect(r.missing.map((m) => [m.questionId, m.reason, m.message])).toEqual([
      ['sp', 'invalid', 'A B is no longer an approved sponsor. Choose another sponsor from the list.'],
    ]);
  });
  it('passes an active sponsor and ignores hidden ones', () => {
    expect(viewComplete(def, 'v', { sp: ok }, { sponsors: { activeIds: ['s1'], directoryAllowed: false } }).complete).toBe(true);
    const hidden = defOf([mk('f'), mk('sp', { type: 'approvedSponsor', visibleWhen: { isTrue: { answer: 'f' } } })]);
    expect(viewComplete(hidden, 'v', { f: false, sp: ok }, { sponsors: { activeIds: [], directoryAllowed: false } }).complete).toBe(true);
  });
});

describe('carriedValues', () => {
  const def = defOf([
    mk('phi'),
    mk('ai'),
    mk('sec.phi', { type: 'yesNoDescribe', carryForward: { from: 'phi', map: 'toYesNoDescribe' } }),
    mk('fact.access', { carryForward: { from: 'phi', map: [{ when: true, value: true }] } }),
    mk('fact.ai', { carryForward: { from: 'ai', map: 'identity' } }),
  ]);

  it('PHI = Yes pre-fills the access fact as Yes; PHI = No pre-fills nothing for the mapped fact', () => {
    const yes = carriedValues(def, { phi: true });
    expect(yes.find((c) => c.targetId === 'fact.access')).toMatchObject({ status: 'suggested', suggested: true });
    expect(yes.find((c) => c.targetId === 'sec.phi')).toMatchObject({ status: 'suggested', suggested: { value: true } });
    const no = carriedValues(def, { phi: false });
    expect(no.find((c) => c.targetId === 'fact.access')).toBeUndefined();
    expect(no.find((c) => c.targetId === 'sec.phi')?.suggested).toEqual({ value: false });
  });

  it('a single-choice source carries yes and no through toYesNoDescribe, and nothing from unsure; the boolean case is unchanged', () => {
    const carried = (v: unknown) => carriedValues(def, { phi: v as never }).find((c) => c.targetId === 'sec.phi');
    expect(carried('yes')).toMatchObject({ status: 'suggested', suggested: { value: true } });
    expect(carried('no')).toMatchObject({ status: 'suggested', suggested: { value: false } });
    expect(carried('unsure')).toBeUndefined();
    expect(carried(true)?.suggested).toEqual({ value: true });
    expect(carried(false)?.suggested).toEqual({ value: false });
    expect(carried('maybe')).toBeUndefined();
  });

  it('an unconfirmed carried value is not an answer and is not routed', () => {
    const answers = { phi: true };
    expect(carriedValues(def, answers).length).toBeGreaterThan(0);
    expect(effectiveAnswers(def, answers)).toEqual({ phi: true });
    expect(isAnswered(effectiveAnswers(def, answers)['fact.access'])).toBe(false);
    expect(viewComplete(defOf([mk('phi'), mk('fact.access', { required: true, carryForward: { from: 'phi', map: 'identity' } })]), 'v', { phi: true }).missing.map((m) => m.questionId)).toEqual(['fact.access']);
  });

  it('confirmed stays confirmed while the source is unchanged', () => {
    const c = carriedValues(def, { phi: true, 'fact.access': true }, { 'fact.access': { source: 'carriedConfirmed', carriedFrom: true } });
    expect(c.find((x) => x.targetId === 'fact.access')?.status).toBe('confirmed');
  });

  it('flags a changed source after confirmation, including a source that was cleared', () => {
    const meta = { 'fact.access': { source: 'carriedConfirmed', carriedFrom: true } };
    const changed = carriedValues(def, { phi: false, 'fact.access': true }, meta);
    expect(changed.find((x) => x.targetId === 'fact.access')).toMatchObject({ status: 'sourceChanged', note: expect.stringContaining('changed') });
    expect(carriedValues(def, { 'fact.access': true }, meta).find((x) => x.targetId === 'fact.access')?.status).toBe('sourceChanged');
  });

  it('a typed answer is left alone', () => {
    const c = carriedValues(def, { phi: true, 'fact.access': false }, { 'fact.access': { source: 'typed' } });
    expect(c.find((x) => x.targetId === 'fact.access')).toBeUndefined();
  });

  it('a hidden source carries nothing', () => {
    const d = defOf([mk('t'), mk('s', { visibleWhen: { isTrue: { answer: 't' } } }), mk('x', { carryForward: { from: 's', map: 'identity' } })]);
    expect(carriedValues(d, { t: false, s: true })).toEqual([]);
  });
});

describe('carriedValues with describeFrom (D-54)', () => {
  const def = defOf([
    mk('ai'),
    mk('aiWhat', { type: 'longText', visibleWhen: { isTrue: { answer: 'ai' } } }),
    mk('risk.ai', { type: 'yesNoDescribe', carryForward: { from: 'ai', map: 'toYesNoDescribe', describeFrom: 'aiWhat' } }),
  ]);
  const target = (answers: Record<string, unknown>, meta: Record<string, unknown> = {}) =>
    carriedValues(def, answers as never, meta as never).find((c) => c.targetId === 'risk.ai');

  it('proposes yes from the parent and the description from the follow-up', () => {
    expect(target({ ai: true, aiWhat: 'It would sort the inbox.' })).toMatchObject({ status: 'suggested', suggested: { value: true, describe: 'It would sort the inbox.' } });
  });

  it('proposes yes alone while the follow-up is empty or blank', () => {
    expect(target({ ai: true })?.suggested).toEqual({ value: true });
    expect(target({ ai: true, aiWhat: '   ' })?.suggested).toEqual({ value: true });
  });

  it('proposes no without a description: a stored follow-up value that is hidden is not carried', () => {
    expect(target({ ai: false, aiWhat: 'left over from when it was yes' })?.suggested).toEqual({ value: false });
  });

  it('without describeFrom the mapping is unchanged', () => {
    const plain = defOf([mk('ai'), mk('aiWhat', { type: 'longText' }), mk('risk.ai', { type: 'yesNoDescribe', carryForward: { from: 'ai', map: 'toYesNoDescribe' } })]);
    expect(carriedValues(plain, { ai: true, aiWhat: 'text' }).find((c) => c.targetId === 'risk.ai')?.suggested).toEqual({ value: true });
  });

  it('describeFrom is ignored by the other mappings', () => {
    const odd = defOf([mk('ai'), mk('aiWhat', { type: 'longText' }), mk('x', { carryForward: { from: 'ai', map: 'identity', describeFrom: 'aiWhat' } })]);
    expect(carriedValues(odd, { ai: true, aiWhat: 'text' }).find((c) => c.targetId === 'x')?.suggested).toBe(true);
  });

  it('a change to the follow-up text after confirmation flags the carried answer, as a change to the parent does', () => {
    const meta = { 'risk.ai': { source: 'carriedConfirmed', carriedFrom: true, carriedDescribeFrom: 'It would sort the inbox.' } };
    const answers = { ai: true, aiWhat: 'It would sort the inbox.', 'risk.ai': { value: true, describe: 'It would sort the inbox.' } };
    expect(target(answers, meta)?.status).toBe('confirmed');
    expect(target({ ...answers, aiWhat: 'Something else.' }, meta)?.status).toBe('sourceChanged');
    expect(target({ ...answers, aiWhat: undefined }, meta)?.status).toBe('sourceChanged');
  });

  it('an answer confirmed with no follow-up text is flagged only once text appears', () => {
    const meta = { 'risk.ai': { source: 'carriedConfirmed', carriedFrom: true } };
    const answers = { ai: true, 'risk.ai': { value: true } };
    expect(target(answers, meta)?.status).toBe('confirmed');
    expect(target({ ...answers, aiWhat: 'Now described.' }, meta)?.status).toBe('sourceChanged');
  });
});

describe('follow-up answers (fu.*)', () => {
  const fus: FollowUpQuestion[] = [
    { id: 'fu.1', label: 'Why?', type: 'longText' },
    { id: 'fu.2', label: 'Sure?', type: 'yesNo' },
    { id: 'fu.3', label: 'Which?', type: 'singleChoice', options: [{ id: 'x', label: 'X' }] },
  ];
  it('validates against the follow-up type', () => {
    expect(validateFollowUpAnswer(fus[0]!, 'because')).toEqual({ ok: true });
    expect(validateFollowUpAnswer(fus[0]!, true)).toEqual({ ok: false, message: 'Enter your answer as text.' });
    expect(validateFollowUpAnswer(fus[1]!, 'yes')).toEqual({ ok: false, message: 'Choose Yes or No.' });
    expect(validateFollowUpAnswer(fus[2]!, 'y')).toEqual({ ok: false, message: 'That choice is not one of the options. Choose one from the list.' });
    expect(validateFollowUpAnswer(fus[2]!, 'x')).toEqual({ ok: true });
  });
  it('accepts "I can\'t answer this" and counts it as answered', () => {
    expect(validateFollowUpAnswer(fus[1]!, { cannotAnswer: true })).toEqual({ ok: true });
    expect(isAnswered({ cannotAnswer: true })).toBe(true);
    expect(validateFollowUpAnswer(fus[1]!, { cannotAnswer: false })).toMatchObject({ ok: false });
  });
  it('validateAnswers routes fu.* to the follow-up, not the definition', () => {
    const def = defOf([mk('a', { type: 'shortText' })]);
    expect(validateAnswers(def, { a: 'ok', 'fu.1': 'text', 'fu.2': { cannotAnswer: true } } as never, fus)).toEqual({});
    expect(validateAnswers(def, { 'fu.2': 'maybe' } as never, fus)).toEqual({ 'fu.2': 'Choose Yes or No.' });
    expect(validateAnswers(def, { 'fu.9': 'x' }, fus)['fu.9']).toContain('not part of this request');
    expect(validateAnswers(def, { a: 5 } as never, fus)).toEqual({ a: 'Enter your answer as text.' });
  });
  it('hidden definition answers are not validated', () => {
    const def = defOf([mk('t'), mk('h', { type: 'number', visibleWhen: { isTrue: { answer: 't' } } })]);
    expect(validateAnswers(def, { t: false, h: 'junk' } as never)).toEqual({});
  });
});

describe('answersHash', () => {
  it('matches the SHA-256 test vectors through the same primitive', async () => {
    const { sha256Hex } = await import('./hash.ts');
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('a'.repeat(1000))).toHaveLength(64);
  });
  it('is equal for a different key order and deterministic', () => {
    const a = { x: 1, y: { value: true, describe: 'd' }, z: 'q' };
    const b = { z: 'q', y: { describe: 'd', value: true }, x: 1 };
    expect(answersHash(a)).toBe(answersHash(b));
    expect(answersHash(a)).toMatch(/^[0-9a-f]{64}$/);
  });
  it('ignores undefined entries and restricts to ids', () => {
    expect(answersHash({ a: 1, b: undefined })).toBe(answersHash({ a: 1 }));
    expect(answersHash({ a: 1, b: 2 }, ['a'])).toBe(answersHash({ a: 1 }));
  });
  it('differs when any value changes (yes vs no vs unanswered)', () => {
    expect(answersHash({ a: true })).not.toBe(answersHash({ a: false }));
    expect(answersHash({ a: false })).not.toBe(answersHash({}));
    expect(answersHash({ a: 1 })).not.toBe(answersHash({ a: '1' }));
  });

  const value = fc.oneof(
    fc.string({ maxLength: 6 }),
    fc.integer({ min: -50, max: 50 }),
    fc.boolean(),
    fc.record({ value: fc.boolean(), describe: fc.string({ maxLength: 4 }) }),
    fc.record({ selected: fc.array(fc.string({ maxLength: 3 }), { maxLength: 3 }) }),
  );
  const map = fc.dictionary(fc.string({ minLength: 1, maxLength: 5 }), value, { maxKeys: 6 });

  it('property: order-independent', () => {
    fc.assert(
      fc.property(map, (m) => {
        const reversed = Object.fromEntries(Object.entries(m).reverse());
        expect(answersHash(reversed as never)).toBe(answersHash(m as never));
      }),
    );
  });
  it('property: changing any one value changes the hash', () => {
    fc.assert(
      fc.property(map, value, fc.nat(), (m, v, i) => {
        const keys = Object.keys(m);
        fc.pre(keys.length > 0);
        const k = keys[i % keys.length]!;
        fc.pre(JSON.stringify(m[k]) !== JSON.stringify(v));
        // key order inside nested objects is irrelevant, so compare canonically via the hash itself
        const changed = { ...m, [k]: v };
        fc.pre(answersHash(changed as never) !== answersHash(m as never) || JSON.stringify(sortKeys(m[k])) !== JSON.stringify(sortKeys(v)));
        expect(answersHash(changed as never)).not.toBe(answersHash(m as never));
      }),
    );
  });
});

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sortKeys(x)]));
  return v;
}

// S9: a structured answer holds only the fields its type has, and none of its text is larger than the short-text limit.
describe('structured answers carry no extra or oversized fields (S9)', () => {
  const big = 'x'.repeat(1_000_000);
  const cases: [string, object, unknown][] = [
    ['money', {}, { amount: 5, currency: 'USD', extra: big }],
    ['moneyRange', {}, { low: 1, high: 2, currency: 'USD', extra: { deep: [big] } }],
    ['multiChoice', { options: opts }, { selected: ['a'], extra: big }],
    ['yesNoDescribe', {}, { value: true, extra: big }],
    ['person', {}, { displayName: 'Pat', extra: big }],
    ['approvedSponsor', {}, { displayName: 'Pat', extra: big }],
    ['table', TBL, { rows: [], extra: big }],
    ['person', {}, { displayName: big }],
    ['person', {}, { displayName: 'Pat', oid: big }],
    ['person', {}, { displayName: 'Pat', mail: big }],
    ['approvedSponsor', {}, { displayName: 'Pat', title: big }],
    ['approvedSponsor', {}, { displayName: 'Pat', department: big }],
    ['approvedSponsor', {}, { displayName: 'Pat', sponsorId: big }],
  ];
  it.each(cases)('%s: refused', (type, extra, value) => {
    expect(validateAnswer(q(type, extra), value).ok).toBe(false);
  });

  it('answers the interface describes still pass', () => {
    expect(validateAnswer(q('money'), { amount: 5, currency: 'USD' }).ok).toBe(true);
    expect(validateAnswer(q('moneyRange'), { low: 1, high: 2, currency: 'USD' }).ok).toBe(true);
    expect(validateAnswer(q('multiChoice', { options: opts }), { selected: ['other'], other: 'x' }).ok).toBe(true);
    expect(validateAnswer(q('yesNoDescribe'), { value: false, describe: 'why' }).ok).toBe(true);
    expect(validateAnswer(q('person'), { oid: 'o', displayName: 'Pat', mail: 'p@example.test', manual: true }).ok).toBe(true);
    expect(validateAnswer(q('approvedSponsor'), { sponsorId: 's1', displayName: 'Pat', mail: 'p@example.test', title: 'Dr', department: 'Nursing' }).ok).toBe(true);
    expect(validateAnswer(q('table', TBL), { rows: [{ name: 'a', cost: 1 }] }).ok).toBe(true);
  });
});

// F5 (security re-test of S9): every field of a person or sponsor answer is a string within the limit (or `manual: true`), whatever its type.
describe('person and sponsor fields are all typed and bounded (F5)', () => {
  const big = 'x'.repeat(200_000);
  const hidden: [string, string, unknown][] = [
    ['person', 'title', { nested: [big] }],
    ['person', 'department', [big]],
    ['person', 'sponsorId', { id: big }],
    ['person', 'title', 7],
    ['person', 'department', true],
    ['approvedSponsor', 'title', { nested: [big] }],
    ['approvedSponsor', 'department', [big]],
    ['approvedSponsor', 'sponsorId', { id: big }],
    ['approvedSponsor', 'oid', { id: big }],
    ['approvedSponsor', 'mail', [big]],
  ];
  it.each(hidden)('%s.%s with a value that is not a short string is refused', (type, key, value) => {
    expect(validateAnswer(q(type), { displayName: 'Pat', [key]: value }).ok).toBe(false);
  });

  it('manual must be exactly true, on both', () => {
    for (const type of ['person', 'approvedSponsor']) {
      expect(validateAnswer(q(type), { displayName: 'Pat', manual: true }).ok).toBe(true);
      expect(validateAnswer(q(type), { displayName: 'Pat', manual: false }).ok).toBe(false);
      expect(validateAnswer(q(type), { displayName: 'Pat', manual: 'yes' }).ok).toBe(false);
    }
  });
});
