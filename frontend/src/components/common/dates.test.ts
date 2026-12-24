import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { longDate } from '../export/pdfCommon.ts';
import { dateWords } from '../progress/stateWords.ts';
import { dayWords, typedDayWords } from './dates.ts';

// A zone behind UTC: 20:30 on the 25th there is already the 26th in UTC.
const was = process.env['TZ'];
beforeAll(() => {
  process.env['TZ'] = 'America/Denver';
});
afterAll(() => {
  if (was === undefined) delete process.env['TZ'];
  else process.env['TZ'] = was;
});

describe('dates a person reads are in their own time zone', () => {
  const NOW = new Date('2026-12-24T12:00:00.000Z');

  it('an instant near midnight UTC is the day it is for the reader (Denver is 6 or 7 hours behind)', () => {
    expect(dayWords('2026-10-26T03:30:00.000Z', { now: NOW })).toBe('October 25');
    expect(dayWords('2026-10-26T07:30:00.000Z', { now: NOW })).toBe('October 26');
  });

  it('every shape reads the same day: with the year, and day-first', () => {
    expect(dayWords('2026-10-26T03:30:00.000Z', { year: 'always' })).toBe('October 25, 2026');
    expect(dayWords('2026-10-26T03:30:00.000Z', { locale: 'en-GB', year: 'always' })).toBe('25 October 2026');
  });

  it('leaves out the year only for this year, by the reader\'s own calendar', () => {
    expect(dayWords('2025-03-02T12:00:00.000Z', { now: NOW })).toBe('March 2, 2025');
    // 1 January 02:00 UTC is still 31 December in Denver: last year there
    expect(dayWords('2027-01-01T02:00:00.000Z', { now: new Date('2026-06-01T12:00:00.000Z') })).toBe('December 31');
  });

  it('a date typed as a date (no time) does not shift in any zone', () => {
    expect(typedDayWords('2026-10-26')).toBe('October 26, 2026');
    expect(typedDayWords('2026-10-26', { locale: 'en-GB' })).toBe('26 October 2026');
    expect(typedDayWords('not a date')).toBe('');
  });

  it('says nothing for what is not a date', () => {
    expect(dayWords('soon')).toBe('');
    expect(dayWords(undefined)).toBe('');
  });
});

describe('the screens that write a day use the reader\'s zone, not UTC', () => {
  it('"signed off" days (progress words) and the export\'s long date read the same day as the rest', () => {
    const NOW = new Date('2026-12-24T12:00:00.000Z');
    expect(dateWords('2026-10-26T03:30:00.000Z', NOW)).toBe('October 25');
    expect(longDate('2026-10-26T03:30:00.000Z')).toBe('October 25, 2026');
  });
});
