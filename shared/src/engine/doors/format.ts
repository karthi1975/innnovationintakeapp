// Answer values as plain text (ARCH-door-requirements §4.4): the copy panel and produced documents share it.
import type { AnswerValue, Question } from '../../definitions/types.ts';
import { isAnswered } from '../answers/value.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The part of a question the formatter reads. A definition `Question` satisfies it. */
export type FormattableQuestion = Pick<Question, 'type'> & { options?: Question['options'] | undefined; columns?: Question['columns'] | undefined };

/** USD with thousands separators and no cents unless there are some: 1500 -> "$1,500", 1500.5 -> "$1,500.50". Deterministic (no locale). */
export function formatUsd(n: number): string {
  if (!Number.isFinite(n)) return '';
  const neg = n < 0;
  const cents = Math.round(Math.abs(n) * 100);
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}$${grouped}${frac === 0 ? '' : `.${String(frac).padStart(2, '0')}`}`;
}

const plainNumber = (n: number): string => (Number.isFinite(n) ? String(n) : '');
const optionLabel = (q: FormattableQuestion, id: string): string => q.options?.find((o) => o.id === id)?.label ?? id;
const cell = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? plainNumber(v) : '');

/** One line per table row, "Column: value; Column: value". Empty cells are left out. */
function tableLines(q: FormattableQuestion, rows: readonly Record<string, unknown>[]): string[] {
  const cols = q.columns ?? [];
  return rows
    .map((r) => {
      const keys = cols.length > 0 ? cols.map((c) => [c.id, c.label] as const) : Object.keys(r).map((k) => [k, k] as const);
      return keys
        .map(([id, label]) => [label, cell(r[id])] as const)
        .filter(([, v]) => v !== '')
        .map(([label, v]) => `${label}: ${v}`)
        .join('; ');
    })
    .filter((l) => l !== '');
}

/**
 * Plain text for an answer: choices as option labels, a person as the display name, money in USD,
 * a range as "$low – $high", a table as one line per row. A blank or missing answer is ''.
 */
export function formatAnswerText(q: FormattableQuestion, value: AnswerValue | undefined): string {
  if (value === undefined || value === null || !isAnswered(value)) return '';
  if (typeof value === 'string') return q.type === 'singleChoice' ? optionLabel(q, value) : value.trim();
  if (typeof value === 'number') return q.type === 'money' ? formatUsd(value) : plainNumber(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (!isObj(value)) return '';
  const o = value as Record<string, unknown>;
  if (o['cannotAnswer'] === true) return 'Cannot answer';
  if (typeof o['amount'] === 'number') return formatUsd(o['amount']);
  if (typeof o['low'] === 'number' && typeof o['high'] === 'number') return `${formatUsd(o['low'])} – ${formatUsd(o['high'])}`;
  if (Array.isArray(o['rows'])) return tableLines(q, o['rows'].filter(isObj)).join('\n');
  if (Array.isArray(o['selected'])) {
    const parts = o['selected'].filter((s): s is string => typeof s === 'string').map((s) => optionLabel(q, s));
    if (typeof o['other'] === 'string' && o['other'].trim() !== '') parts.push(`Other: ${o['other'].trim()}`);
    return parts.join(', ');
  }
  if (typeof o['value'] === 'boolean') {
    const d = typeof o['describe'] === 'string' ? o['describe'].trim() : '';
    return `${o['value'] ? 'Yes' : 'No'}${d === '' ? '' : ` – ${d}`}`;
  }
  if (typeof o['displayName'] === 'string') return o['displayName'].trim();
  return '';
}
