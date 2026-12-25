/**
 * The one place dates become words. Every date a person reads is in their own time zone: an instant (an ISO time) is written for the
 * reader's calendar, so "signed off October 25" is the same wherever it is read. A date a person typed as a date (year-month-day, no time)
 * is a calendar day, not an instant, and never shifts (`typedDayWords`).
 */
export interface DayOptions {
  /** `en-US` "October 25, 2026" (default), or `en-GB` "25 October 2026". */
  locale?: 'en-US' | 'en-GB';
  /** `otherYear` (default): the year only when it is not this year. `always`: the year is always said. */
  year?: 'otherYear' | 'always';
  /** The clock "this year" is read from. */
  now?: Date;
  /** `long` (default) "October", `short` "Oct". */
  month?: 'long' | 'short';
}

const format = (d: Date, o: DayOptions, withYear: boolean): string =>
  d.toLocaleDateString(o.locale ?? 'en-US', { month: o.month ?? 'long', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });

/** An instant as a day in the reader's own zone. Empty for a value that is not a date. */
export function dayWords(iso: string | undefined, options: DayOptions = {}): string {
  if (iso === undefined) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = options.now ?? new Date();
  return format(d, options, options.year === 'always' || d.getFullYear() !== now.getFullYear());
}

/** A typed day ("2026-10-26"): the same calendar day for everybody, in every zone. Empty for text that is not a date. */
export function typedDayWords(ymd: string, options: DayOptions = {}): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? format(d, options, true) : '';
}

/** Whole calendar days from `then` to `now`, in the reader's own zone: 11 pm yesterday is 1 day at 9 am, and 9 am today is 0. Never negative. */
export function calendarDaysBetween(then: Date | string, now: Date): number {
  const t = typeof then === 'string' ? new Date(then) : then;
  if (Number.isNaN(t.getTime())) return 0;
  const midnight = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(0, Math.round((midnight(now) - midnight(t)) / 864e5));
}
