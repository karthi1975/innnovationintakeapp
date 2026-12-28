import { describe, expect, it } from 'vitest';
import { startRequestWords, withArticle } from './article.ts';

describe('withArticle', () => {
  it.each([
    ['Innovation', 'an Innovation'],
    ['Architecture', 'an Architecture'],
    ['EDW', 'an EDW'],
    ['Applications Portfolio', 'an Applications Portfolio'],
    ['AI', 'an AI'],
    ['Security', 'a Security'],
    ['Compliance', 'a Compliance'],
    ['Legal', 'a Legal'],
    ['Project Management', 'a Project Management'],
  ])('%s -> %s', (label, expected) => {
    expect(withArticle(label)).toBe(expected);
  });
  it('handles a vowel letter said as a consonant and a consonant letter said as a vowel', () => {
    expect(withArticle('University')).toBe('a University');
    expect(withArticle('HR')).toBe('an HR');
    expect(withArticle('SQL')).toBe('an SQL');
  });
});

describe('startRequestWords', () => {
  it.each([
    ['Innovation', 'Start an Innovation request'],
    ['IT request', 'Start an IT request'],
    ['Data Request ', 'Start a Data Request'],
    ['HR', 'Start an HR request'],
  ])('%s -> %s', (label, expected) => {
    expect(startRequestWords(label)).toBe(expected);
  });
});
