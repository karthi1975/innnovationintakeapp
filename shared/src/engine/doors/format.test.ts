import { describe, expect, it } from 'vitest';
import { formatAnswerText, formatUsd } from './index.ts';

describe('formatAnswerText', () => {
  it('formats each answer shape as plain text', () => {
    expect(formatAnswerText({ type: 'yesNo' }, true)).toBe('Yes');
    expect(formatAnswerText({ type: 'yesNo' }, false)).toBe('No');
    expect(formatAnswerText({ type: 'money' }, { amount: 1234567, currency: 'USD' })).toBe('$1,234,567');
    expect(formatAnswerText({ type: 'moneyRange' }, { low: 10, high: 20.5, currency: 'USD' })).toBe('$10 – $20.50');
    expect(formatAnswerText({ type: 'singleChoice', options: [{ id: 'a', label: 'Alpha' }] }, 'a')).toBe('Alpha');
    expect(formatAnswerText({ type: 'multiChoice', options: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }] }, { selected: ['a', 'b'], other: 'Gamma' })).toBe('Alpha, Beta, Other: Gamma');
    expect(formatAnswerText({ type: 'yesNoDescribe' }, { value: true, describe: 'PHI' })).toBe('Yes – PHI');
    expect(formatAnswerText({ type: 'person' }, { displayName: 'Ann Lee' })).toBe('Ann Lee');
    expect(formatAnswerText({ type: 'shortText' }, '  hi ')).toBe('hi');
    expect(formatAnswerText({ type: 'number' }, 4)).toBe('4');
  });
  it('formats a table one line per row and blank as empty text', () => {
    const columns = [{ id: 'n', label: 'Name', type: 'shortText' as const }, { id: 't', label: 'Target', type: 'number' as const }];
    expect(formatAnswerText({ type: 'table', columns }, { rows: [{ n: 'A', t: 1 }, { n: 'B', t: '' }, { n: '', t: '' }] })).toBe('Name: A; Target: 1\nName: B');
    expect(formatAnswerText({ type: 'shortText' }, undefined)).toBe('');
    expect(formatAnswerText({ type: 'shortText' }, '   ')).toBe('');
  });
  it('USD helper', () => {
    expect(formatUsd(0)).toBe('$0');
    expect(formatUsd(999)).toBe('$999');
    expect(formatUsd(1000)).toBe('$1,000');
    expect(formatUsd(-1500.5)).toBe('-$1,500.50');
    expect(formatUsd(Number.NaN)).toBe('');
  });
});
