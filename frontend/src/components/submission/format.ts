/** Small date and plural helpers for the submitter screens. */
import type { AnswerValue } from '@intake/shared/definitions/types';
import { typedDayWords } from '../common/dates.ts';
import type { StageStripItem } from '../layout/AppStageStrip.tsx';

const sameDay = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString();

/** "today 10:42" or "9 Dec". Empty for a value that is not a date. */
export function formatWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (sameDay(d, now)) return `today ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** The same inside a sentence: "today 10:42" or "on 9 Dec" ("Removed on 9 Dec", but "Removed today 10:42"). */
export function formatOnWhen(iso: string, now: Date = new Date()): string {
  const when = formatWhen(iso, now);
  return when === '' || sameDay(new Date(iso), now) ? when : `on ${when}`;
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The submitter view's stage strip as the strip component takes it. */
export function stripItems(strip: readonly { id: string; label: string; state: 'done' | 'current' | 'upcoming' }[]): StageStripItem[] {
  return strip.map((s) => (s.state === 'upcoming' ? { id: s.id, label: s.label, state: 'upcoming' } : { id: s.id, label: s.label, state: s.state }));
}

/** A decision answer in words: a choice by its label, a date as "March 31, 2026", anything else as it is. The page and the PDF say the same. */
export function decisionText(value: AnswerValue, options: readonly { id: string; label: string }[] | undefined): string {
  if (typeof value === 'string') {
    const choice = options?.find((o) => o.id === value);
    if (choice) return choice.label;
    const typed = typedDayWords(value, { year: 'always' });
    if (typed) return typed;
    return value;
  }
  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}
